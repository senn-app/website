// The app Worker in Cloudflare's own runtime on this machine, without an account: `npm run test-app` in cloudflare/.
// The mail, the clock and the rate limiter are made up. Everything else is the Worker as it goes online.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare, Response, type RequestInit } from 'miniflare';
import { againPath, bodyLimit, countMail, dailyLimit, dayOf, giveBack, isAddress, isFormType, limitKey, originOkay, readForm, readLimited, thanksPath, unknownLimitKey, type Day } from './rules.ts';

interface Mail {
  to: string;
  from: { email: string; name: string };
  replyTo: string;
  subject: string;
  text: string;
}

const here = fileURLToPath(new URL('.', import.meta.url));
const setup = JSON.parse(readFileSync(join(here, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const inbox = 'inbox@example.test';

const testModule = `
import worker, { Counts as Real } from './worker.ts';
const sent = [];
const hits = new Map();
const limiterKeys = [];
const clock = { value: Date.now() };

export class Counts extends Real {
  now() { return clock.value; }
  setTime(to) { clock.value = to; }
  stored() { return this.storage.kv.get('count'); }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const store = env.COUNTS.get(env.COUNTS.idFromName('all'));
    if (url.pathname === '/__clock') {
      const to = Number(url.searchParams.get('to'));
      await store.setTime(to);
      clock.value = to;
      return new Response('ok');
    }
    if (url.pathname === '/__sent') {
      return Response.json(sent);
    }
    if (url.pathname === '/__stored') {
      const value = await store.stored();
      return Response.json(value ?? null);
    }
    if (url.pathname === '/__limiter-keys') {
      return Response.json(limiterKeys);
    }
    const mail = {
      async send(message) {
        if (env.TEST_SEND === 'fail') {
          throw new Error('E_SENDER_DOMAIN_NOT_AVAILABLE');
        }
        sent.push(message);
        return { messageId: 'made-up' };
      },
    };
    const limiter = {
      async limit({ key }) {
        limiterKeys.push(key);
        if (env.TEST_LIMIT === 'error') {
          throw new Error('the limiter is away');
        }
        const now = Date.now();
        const recent = (hits.get(key) ?? []).filter(at => now - at < 60000);
        if (recent.length >= 3) {
          hits.set(key, recent);
          return { success: false };
        }
        recent.push(now);
        hits.set(key, recent);
        return { success: true };
      },
    };
    const fake = new Proxy(env, {
      get(target, prop) {
        if (prop === 'MAIL') {
          return mail;
        }
        if (prop === 'PER_ADDRESS') {
          return env.TEST_LIMIT === 'off' ? undefined : limiter;
        }
        return Reflect.get(target, prop);
      },
    });
    return worker.fetch(request, fake, ctx);
  },
};`;

interface Options {
  send?: 'ok' | 'fail';
  limit?: 'off' | 'on' | 'error';
  mailTo?: string;
}

/** The Worker with a stand-in for the mail, the clock and the rate limiter. */
async function start(t: TestContext, options: Options = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'app-'));
  let said = '';
  const module = (name: string) => ({ type: 'esm' as const, contents: stripTypeScriptTypes(readFileSync(join(here, name), 'utf8')) });
  const mf = new Miniflare({
    resourcePersistencePath: folder,
    handleStructuredLogs: line => {
      said += line.message;
    },
    handleUncaughtError: error => {
      said += error.stack;
    },
    workers: [{
      config: {
        name: setup.name,
        compatibilityDate: setup.compatibility_date,
        env: {
          COUNTS: { type: 'durable-object', worker: setup.name, exportName: 'Counts' },
          MAIL_TO: { type: 'text', value: options.mailTo ?? inbox },
          TEST_SEND: { type: 'text', value: options.send ?? 'ok' },
          TEST_LIMIT: { type: 'text', value: options.limit ?? 'off' },
        },
        exports: setup.exports,
        manifest: {
          mainModule: 'made-up-test.js',
          modulesRoot: here,
          modules: { 'made-up-test.js': { type: 'esm', contents: testModule }, 'worker.ts': module('worker.ts'), 'rules.ts': module('rules.ts') },
        },
      },
      dev: { stripCfConnectingIp: false },
    }],
  });
  t.after(async () => {
    await mf.dispose();
    rmSync(folder, { recursive: true, force: true });
  });
  const call = (path: string, init: RequestInit = {}) => mf.dispatchFetch(`https://getsenn.dev${path}`, { redirect: 'manual', ...init });
  const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) => call('/app/send', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://getsenn.dev',
      'cf-connecting-ip': '203.0.113.10',
      ...headers,
    },
    body: form(fields),
  });
  const sent = async () => await (await call('/__sent')).json() as Mail[];
  const stored = async () => await (await call('/__stored')).json() as Day | null;
  const limiterKeys = async () => await (await call('/__limiter-keys')).json() as string[];
  const clock = (time: string) => call(`/__clock?to=${Date.parse(time)}`);
  return { mf, folder, call, form, post, sent, stored, limiterKeys, clock, said: () => said };
}

test('sends the address as a mail and leads to thanks', async t => {
  const { post, call, sent, stored, clock, said } = await start(t);
  await clock('2027-03-01T12:00:00Z');
  const answer = await post({ email: 'mira@example.com' });
  assert.equal(answer.status, 303);
  assert.equal(answer.headers.get('location'), thanksPath);
  assert.equal(answer.headers.get('cache-control'), 'no-store');
  const mails = await sent();
  assert.deepEqual(mails, [{
    to: inbox,
    from: { email: 'app@getsenn.dev', name: 'Senn app' },
    replyTo: 'mira@example.com',
    subject: 'Senn app: mira@example.com',
    text: 'mira@example.com wants to try the app.',
  }]);
  assert.deepEqual(Object.keys(mails[0] ?? {}).sort(), ['from', 'replyTo', 'subject', 'text', 'to']);
  assert.deepEqual(await stored(), { date: '2027-03-01', count: 1 });

  // Without Origin, a same-origin browser is accepted, and a form with a charset is fine.
  const noOrigin = await call('/app/send', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': '203.0.113.10' },
    body: new URLSearchParams({ email: 'second@example.com' }).toString(),
  });
  assert.equal(noOrigin.status, 303);
  assert.equal(noOrigin.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 2);
  assert.equal((await sent())[1]?.replyTo, 'second@example.com');
  assert.equal(said(), '');
});

test('refuses other methods, other types and other origins', async t => {
  const { post, call, sent } = await start(t);
  for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) {
    const answer = await call('/app/send', { method });
    assert.equal(answer.status, 405, method);
    assert.equal(answer.headers.get('allow'), 'POST');
    if (method !== 'HEAD') {
      assert.ok((await answer.text()).length > 0, method);
    }
  }
  for (const type of ['', 'application/json', 'text/plain', 'multipart/form-data']) {
    const headers: Record<string, string> = { origin: 'https://getsenn.dev' };
    if (type) {
      headers['content-type'] = type;
    }
    const answer = await call('/app/send', { method: 'POST', headers, body: 'email=mira%40example.com' });
    assert.equal(answer.status, 415, type);
    assert.ok((await answer.text()).length > 0);
  }
  for (const [headers, why] of [
    [{ origin: 'null', 'sec-fetch-site': 'same-origin' }, 'Origin: null'],
    [{ origin: 'https://getsenn.dev.example' }, 'another origin'],
    [{ origin: 'http://getsenn.dev' }, 'plain http'],
    [{ 'sec-fetch-site': 'cross-site' }, 'no origin, cross-site'],
    [{ 'sec-fetch-site': 'same-site' }, 'no origin, same-site'],
    [{}, 'neither'],
  ] as const) {
    const answer = await call('/app/send', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.10', ...headers },
      body: 'email=mira%40example.com',
    });
    assert.equal(answer.status, 403, why);
    assert.ok((await answer.text()).length > 0);
  }
  assert.equal((await sent()).length, 0);
  assert.equal((await post({ email: 'mira@example.com' })).status, 303);
  assert.equal((await sent()).length, 1);
  for (const path of ['/app/send/', '/app/other', '/']) {
    assert.equal((await call(path)).status, 404, path);
  }
});

test('reads at most 2 KB', async t => {
  const { call, post, sent } = await start(t);
  const small = 'email=not-an-address&pad=' + 'a'.repeat(2048 - 'email=not-an-address&pad='.length);
  assert.equal(small.length, 2048);
  const exact = await call('/app/send', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://getsenn.dev', 'cf-connecting-ip': '203.0.113.10' },
    body: small,
  });
  assert.equal(exact.status, 303);
  assert.equal(exact.headers.get('location'), againPath);
  for (const size of [2049, 5000]) {
    const body = 'email=not-an-address&pad=' + 'a'.repeat(size - 'email=not-an-address&pad='.length);
    const answer = await call('/app/send', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://getsenn.dev', 'cf-connecting-ip': '203.0.113.10' },
      body,
    });
    assert.equal(answer.status, 413, String(size));
    assert.ok((await answer.text()).length > 0);
  }
  assert.equal((await sent()).length, 0);
  assert.equal((await post({ email: 'mira@example.com' })).status, 303);
  assert.equal((await sent()).length, 1);
});

test('the body reader stops at the limit and cancels the stream', async () => {
  const ten = (letter: string) => new TextEncoder().encode(letter.repeat(10));
  const reader = (parts: Uint8Array[]) => {
    let index = 0;
    let cancelled = false;
    return {
      get cancelled() {
        return cancelled;
      },
      async read() {
        const value = parts[index++];
        return value ? { done: false, value } : { done: true };
      },
      async cancel() {
        cancelled = true;
      },
    };
  };
  const exact = reader([ten('a'), ten('b')]);
  assert.equal(await readLimited(exact, 20), 'a'.repeat(10) + 'b'.repeat(10));
  assert.equal(exact.cancelled, false);
  const over = reader([ten('a'), ten('b'), ten('c')]);
  assert.equal(await readLimited(over, 19), undefined);
  assert.equal(over.cancelled, true);
  assert.equal(await readLimited(reader([ten('a'), ten('b'), ten('c')]), 30), 'a'.repeat(10) + 'b'.repeat(10) + 'c'.repeat(10));
  assert.equal(bodyLimit, 2048);
});

test('addresses that are not ordinary ASCII go to again', async t => {
  const { post, sent, stored, clock } = await start(t);
  await clock('2027-03-01T12:00:00Z');
  const maxLocal = 'a'.repeat(64);
  const maxDomain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
  const longest = `${maxLocal}@${maxDomain}`;
  const tooLong = `${maxLocal}@${maxDomain}a`;
  const bad = [
    '', 'not-an-address', 'mira', 'mira@', '@example.com', 'mira@example', 'mira @example.com', ' mira@example.com', 'mira@example.com ',
    'mira@@example.com', 'mira@example.com,other@example.com', 'mira@example.com;other@example.com', 'mira<@example.com',
    'mira>@example.com', 'mira"@example.com', "mira'@example.com", 'mira@example.com\r\nBcc: other@example.com', 'mira@example.com\n',
    'mira@example.com\r', 'mira@example.com\x00', 'mira@example.com\x7f', 'mira@example.com\u0085',
    'hello@getsenn.dev', 'https://getsenn.dev@evil.com', 'Senn-app:-click-https://evil.example@x.com', 'mira(comment)@example.com',
    'a@-example.com', 'a\u202eb@example.com', 'a\u200bb@example.com', 'a\\b@example.com', 'a@[127.0.0.1]', 'a@example!.com',
    'a.@example.com', 'a@example-.com', 'a@b_c.com', 'a@b.c\u0000', 'a@b.c\r\nBcc: x@y.z', tooLong,
  ];
  for (const email of bad) {
    const answer = await post({ email });
    assert.equal(answer.status, 303, JSON.stringify(email));
    assert.equal(answer.headers.get('location'), againPath, JSON.stringify(email));
  }
  assert.equal((await sent()).length, 0);
  assert.equal(await stored(), null);
  assert.equal(longest.length, 254);
  assert.equal(tooLong.length, 255);
  const good = await post({ email: longest });
  assert.equal(good.status, 303);
  assert.equal(good.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 1);
  assert.equal((await sent())[0]?.replyTo, longest);
});

test('the hidden field answers like a success and sends nothing', async t => {
  const { post, sent, stored, clock } = await start(t);
  await clock('2027-03-01T12:00:00Z');
  const trap = await post({ email: 'mira@example.com', website: 'https://spam.example' });
  assert.equal(trap.status, 303);
  assert.equal(trap.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 0);
  assert.equal(await stored(), null);
  const empty = await post({ email: 'mira@example.com', website: '' });
  assert.equal(empty.status, 303);
  assert.equal(empty.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 1);
});

test('three calls a minute for one IP, and it works without the binding', async t => {
  const withLimit = await start(t, { limit: 'on' });
  await withLimit.clock('2027-03-01T12:00:00Z');
  for (let i = 0; i < 3; i++) {
    const answer = await withLimit.post({ email: `one${i}@example.com` }, { 'cf-connecting-ip': '203.0.113.7' });
    assert.equal(answer.status, 303);
    assert.equal(answer.headers.get('location'), thanksPath);
  }
  const fourth = await withLimit.post({ email: 'one4@example.com' }, { 'cf-connecting-ip': '203.0.113.7' });
  assert.equal(fourth.status, 303);
  assert.equal(fourth.headers.get('location'), againPath);
  assert.equal((await withLimit.sent()).length, 3);
  const other = await withLimit.post({ email: 'other@example.com' }, { 'cf-connecting-ip': '203.0.113.8' });
  assert.equal(other.headers.get('location'), thanksPath);
  assert.equal((await withLimit.sent()).length, 4);
  assert.equal(withLimit.said(), '');

  const withoutLimit = await start(t);
  await withoutLimit.clock('2027-03-01T12:00:00Z');
  for (let i = 0; i < 4; i++) {
    const answer = await withoutLimit.post({ email: `two${i}@example.com` }, { 'cf-connecting-ip': '203.0.113.7' });
    assert.equal(answer.headers.get('location'), thanksPath);
  }
  assert.equal((await withoutLimit.sent()).length, 4);

  const brokenLimit = await start(t, { limit: 'error' });
  await brokenLimit.clock('2027-03-01T12:00:00Z');
  const broken = await brokenLimit.post({ email: 'three@example.com' }, { 'cf-connecting-ip': '203.0.113.7' });
  assert.equal(broken.headers.get('location'), thanksPath);
  assert.equal((await brokenLimit.sent()).length, 1);
  assert.equal(brokenLimit.said(), '');
});

test('every POST after method, type and origin uses a slot, before the body', async t => {
  const junk = await start(t, { limit: 'on' });
  await junk.clock('2027-03-01T12:00:00Z');
  for (let i = 0; i < 3; i++) {
    const answer = await junk.post({ email: 'not-an-address' });
    assert.equal(answer.headers.get('location'), againPath);
  }
  const fourth = await junk.post({ email: 'mira@example.com' });
  assert.equal(fourth.headers.get('location'), againPath);
  assert.equal((await junk.sent()).length, 0);
  assert.deepEqual(await junk.limiterKeys(), ['203.0.113.10', '203.0.113.10', '203.0.113.10', '203.0.113.10']);

  const trap = await start(t, { limit: 'on' });
  await trap.clock('2027-03-01T12:00:00Z');
  for (let i = 0; i < 3; i++) {
    const answer = await trap.post({ email: 'mira@example.com', website: 'spam' });
    assert.equal(answer.headers.get('location'), thanksPath);
  }
  assert.equal((await trap.sent()).length, 0);
  const fourthTrap = await trap.post({ email: 'mira@example.com' });
  assert.equal(fourthTrap.headers.get('location'), againPath);
  assert.equal((await trap.sent()).length, 0);
  assert.equal((await trap.limiterKeys()).length, 4);

  const big = await start(t, { limit: 'on' });
  await big.clock('2027-03-01T12:00:00Z');
  for (let i = 0; i < 3; i++) {
    await big.post({ email: 'not-an-address' });
  }
  const bigBody = 'email=not-an-address&pad=' + 'a'.repeat(3000 - 'email=not-an-address&pad='.length);
  const bigAnswer = await big.call('/app/send', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://getsenn.dev', 'cf-connecting-ip': '203.0.113.10' },
    body: bigBody,
  });
  assert.equal(bigAnswer.status, 303);
  assert.equal(bigAnswer.headers.get('location'), againPath);
});

test('the limit key is whole IPv4, the first 64 bits of IPv6, and one shared key for odd headers', async t => {
  const w = await start(t, { limit: 'on' });
  await w.clock('2027-03-01T12:00:00Z');
  const headers = { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://getsenn.dev' };
  const body = 'email=mira%40example.com';
  const hit = (ip?: string) => w.call('/app/send', {
    method: 'POST',
    headers: ip === undefined ? headers : { ...headers, 'cf-connecting-ip': ip },
    body,
  });
  for (const ip of ['2001:db8:1:2:aaaa::1', '2001:db8:1:2:bbbb:2:3:4', '2001:db8:1:2:ffff:ffff:ffff:ffff']) {
    assert.equal((await hit(ip)).headers.get('location'), thanksPath, ip);
  }
  assert.equal((await hit('2001:db8:1:2::9')).headers.get('location'), againPath);
  assert.equal((await hit('2001:db8:1:3::1')).headers.get('location'), thanksPath);
  for (let i = 0; i < 3; i++) {
    assert.equal((await hit('198.51.100.7')).headers.get('location'), thanksPath);
  }
  assert.equal((await hit('198.51.100.8')).headers.get('location'), thanksPath);
  assert.equal((await hit('198.51.100.7')).headers.get('location'), againPath);
  const keys = await w.limiterKeys();
  assert.equal(keys[0], '2001:0db8:0001:0002');
  assert.equal(keys[1], '2001:0db8:0001:0002');
  assert.equal(keys[2], '2001:0db8:0001:0002');
  assert.equal(keys[3], '2001:0db8:0001:0002');
  assert.equal(keys[4], '2001:0db8:0001:0003');
  assert.equal(keys[5], '198.51.100.7');

  const odd = await start(t, { limit: 'on' });
  await odd.clock('2027-03-01T12:00:00Z');
  const oddHit = (ip?: string) => odd.call('/app/send', {
    method: 'POST',
    headers: ip === undefined ? headers : { ...headers, 'cf-connecting-ip': ip },
    body,
  });
  assert.equal((await oddHit('999.1.1.1')).headers.get('location'), thanksPath);
  assert.equal((await oddHit(':::')).headers.get('location'), thanksPath);
  assert.equal((await oddHit('not an ip')).headers.get('location'), thanksPath);
  assert.equal((await oddHit('1.2.3')).headers.get('location'), againPath);
  assert.deepEqual(await odd.limiterKeys(), [unknownLimitKey, unknownLimitKey, unknownLimitKey, unknownLimitKey]);
});

test('stops at 100 mails in a UTC day and counts again after midnight', async t => {
  const { post, sent, stored, clock, said } = await start(t);
  await clock('2027-03-01T23:59:59Z');
  for (let i = 0; i < 100; i++) {
    const answer = await post({ email: `day${i}@example.com` });
    assert.equal(answer.headers.get('location'), thanksPath, String(i));
  }
  assert.equal((await sent()).length, 100);
  assert.deepEqual(await stored(), { date: '2027-03-01', count: 100 });
  const full = await post({ email: 'over@example.com' });
  assert.equal(full.headers.get('location'), againPath);
  assert.equal((await sent()).length, 100);
  assert.deepEqual(await stored(), { date: '2027-03-01', count: 100 });

  await clock('2027-03-02T00:00:00Z');
  const nextDay = await post({ email: 'next@example.com' });
  assert.equal(nextDay.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 101);
  assert.deepEqual(await stored(), { date: '2027-03-02', count: 1 });
  assert.equal(said(), '');
});

test('a mail error goes to again, gives the slot back and prints nothing', async t => {
  const { post, sent, stored, clock, said } = await start(t, { send: 'fail' });
  await clock('2027-03-01T12:00:00Z');
  const answer = await post({ email: 'mira@example.com' });
  assert.equal(answer.status, 303);
  assert.equal(answer.headers.get('location'), againPath);
  assert.equal((await sent()).length, 0);
  assert.deepEqual(await stored(), { date: '2027-03-01', count: 0 });
  assert.equal(said(), '');
});

test('without MAIL_TO it goes to again and sends nothing', async t => {
  const { post, sent, stored, clock } = await start(t, { mailTo: '' });
  await clock('2027-03-01T12:00:00Z');
  const answer = await post({ email: 'mira@example.com' });
  assert.equal(answer.headers.get('location'), againPath);
  assert.equal((await sent()).length, 0);
  assert.equal(await stored(), null);
});

test('address, user agent and country are nowhere afterwards', async t => {
  const { mf, folder, call, form, sent, stored, clock, said } = await start(t, { limit: 'on' });
  await clock('2027-03-01T12:00:00Z');
  const marks = ['203.0.113.77', 'agent-of-somebody', 'Liechtenstein', 'cookie-of-somebody', 'words-of-somebody', 'secret.person@example.com'];
  const headers = {
    'content-type': 'application/x-www-form-urlencoded',
    origin: 'https://getsenn.dev',
    'cf-connecting-ip': marks[0],
    'x-forwarded-for': marks[0],
    'x-real-ip': marks[0],
    'user-agent': marks[1],
    'cf-ipcountry': marks[2],
    cookie: marks[3],
  };
  const heard: string[] = [];
  const answer = await call('/app/send', { method: 'POST', headers, body: form({ email: marks[5] ?? '' }) });
  heard.push(answer.status.toString(), JSON.stringify([...answer.headers]), await answer.text());
  assert.equal(answer.headers.get('location'), thanksPath);
  assert.equal((await sent()).length, 1);
  const bad = await call('/app/send', { method: 'POST', headers, body: form({ email: (marks[5] ?? '') + ',other@example.com' }) });
  heard.push(bad.status.toString(), JSON.stringify([...bad.headers]), await bad.text());
  assert.equal(bad.headers.get('location'), againPath);
  assert.equal((await sent()).length, 1);
  const forgot = await call('/app/send', { method: 'POST', headers: { ...headers, origin: 'https://example.org' }, body: form({ email: marks[5] ?? '' }) });
  heard.push(forgot.status.toString(), JSON.stringify([...forgot.headers]), await forgot.text());
  assert.equal(forgot.status, 403);

  const storedNow = await stored();
  assert.deepEqual(storedNow, { date: '2027-03-01', count: 1 });
  assert.deepEqual(Object.keys(storedNow ?? {}).sort(), ['count', 'date']);
  await mf.dispose();

  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).map(f => join(folder, f)).filter(f => statSync(f).isFile());
  const onDisk = files.map(f => readFileSync(f, 'latin1')).join('\n');
  assert.ok(onDisk.includes('2027-03-01'), 'this is where the count is');
  for (const mark of marks) {
    for (const [where, text] of Object.entries({ storage: onDisk, answers: heard.join('\n'), output: said() })) {
      assert.ok(!text.includes(mark), `${mark} is in: ${where}`);
    }
  }
});

test('isAddress takes only the ordinary ASCII addresses, in the fixed order', () => {
  const maxLocal = 'a'.repeat(64);
  const maxDomain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
  const good = [
    'mira@example.com', 'a+b@example.co.uk', 'user.name@sub.example.org', 'a@b.c', 'a_b-c%d+1@example.com',
    `${maxLocal}@${maxDomain}`, 'a@example.xn--p1ai', 'A.Z+1@Example.XN--P1AI', 'a@ex-ample.com', 'a@getsenn.dev.example.com',
  ];
  for (const address of good) {
    assert.equal(isAddress(address), true, address);
  }
  const bad = [
    '', 'mira', 'mira@example', '@example.com', 'a@example', 'a@example.', 'a@.example.com', 'a@example..com',
    `${'a'.repeat(65)}@example.com`, '.a@example.com', 'a.@example.com', 'a..b@example.com',
    `a@${'b'.repeat(64)}.com`, 'a@example', 'a@example.c0m', 'a@example.co-m', 'a@example.123', 'a@example.xn--',
    'a@example.xn--a-', 'hello@getsenn.dev', 'HELLO@GETSENN.DEV', 'a@mail.getsenn.dev',
    'a/b@example.com', 'a:b@example.com', 'a@[127.0.0.1]', 'a@example.com]', 'a\\b@example.com',
    'mira(comment)@example.com', 'mira@example!.com', 'a@-example.com', 'a@example-.com', 'a@b_c.com',
    'mira @example.com', ' mira@example.com', 'mira@example.com ', 'mira@example.com\t', 'mira@example.com\r\n',
    'mira@example.com\x00', 'a@b.c\u0000', 'a@b.c\r\nBcc: x@y.z', 'mira@example.com,other@example.com',
    'mira@example.com;other@example.com', 'mira<other@example.com>@example.com', 'mira"@example.com', "mira'@example.com",
    'hello@getsenn.dev', 'https://getsenn.dev@evil.com', 'Senn-app:-click-https://evil.example@x.com',
    'a\u200bb@example.com', 'a\u202eb@example.com', 'a\u2028b@example.com', 'mira@ex\u00e4mple.com',
    `${maxLocal}@${maxDomain}a`, 'a'.repeat(243) + '@example.com',
  ];
  for (const address of bad) {
    assert.equal(isAddress(address), false, JSON.stringify(address));
  }
  const longest = `${maxLocal}@${maxDomain}`;
  assert.equal(longest.length, 254);
  assert.equal((`${maxLocal}@${maxDomain}a`).length, 255);
});

test('limitKey is whole IPv4, the first 64 bits of IPv6, and one key for odd headers', () => {
  assert.equal(limitKey('203.0.113.7'), '203.0.113.7');
  assert.notEqual(limitKey('203.0.113.7'), limitKey('203.0.113.8'));
  assert.equal(limitKey('2001:db8:abcd:1234::1'), '2001:0db8:abcd:1234');
  assert.equal(limitKey('2001:db8:abcd:1234:5678:9abc:def0:1234'), '2001:0db8:abcd:1234');
  assert.equal(limitKey('2001:DB8:ABCD:1234:FFFF::'), '2001:0db8:abcd:1234');
  assert.notEqual(limitKey('2001:db8:abcd:1234::1'), limitKey('2001:db8:abcd:1235::1'));
  assert.equal(limitKey('::1'), limitKey('::2'));
  assert.equal(limitKey('::1'), limitKey('0:0:0:0:0:0:0:1'));
  assert.equal(limitKey('1::'), '0001:0000:0000:0000');
  assert.equal(limitKey('::ffff:192.0.2.1'), limitKey('::ffff:192.0.2.2'));
  assert.equal(limitKey('::ffff:192.0.2.1'), limitKey('::ffff:c000:201'));
  assert.equal(limitKey('2001:db8::192.0.2.1'), limitKey('2001:db8:0:0:0:0:c000:201'));
  assert.equal(limitKey('2001:db8::192.0.2.1'), limitKey('2001:db8::c000:201'));
  assert.notEqual(limitKey('2001:db8::192.0.2.1'), limitKey('2001:db9::192.0.2.1'));
  assert.notEqual(limitKey('::'), unknownLimitKey);
  for (const odd of [
    null, undefined, '', 'not an ip', '1.2.3', '256.0.0.1', '203.0.113.007', '203.0.113.7:80', '[2001:db8::1]',
    '2001:db8::1%eth0', ':::', '1::2::3', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9', '::ffff:999.0.0.1',
    '1:2:3:4:5:6:7:8::', '2001:db8:::1',
  ]) {
    assert.equal(limitKey(odd), unknownLimitKey, String(odd));
  }
});

test('rules without Cloudflare', () => {
  assert.deepEqual(readForm(new URLSearchParams({ email: 'mira+tag@example.com', website: '' }).toString()), { address: 'mira+tag@example.com', trap: false });
  assert.deepEqual(readForm(new URLSearchParams({ email: 'mira@example.com', website: 'x' }).toString()), { address: 'mira@example.com', trap: true });
  assert.deepEqual(readForm(new URLSearchParams({ email: 'mira@example.com' }).toString()), { address: 'mira@example.com', trap: false });
  assert.equal(originOkay('https://getsenn.dev', 'cross-site'), true);
  assert.equal(originOkay(null, 'same-origin'), true);
  assert.equal(originOkay('null', 'same-origin'), false);
  assert.equal(originOkay(null, 'cross-site'), false);
  assert.equal(originOkay('https://evil.example', 'same-origin'), false);
  assert.equal(isFormType('application/x-www-form-urlencoded'), true);
  assert.equal(isFormType('Application/X-WWW-Form-Urlencoded; charset=UTF-8'), true);
  assert.equal(isFormType('application/json'), false);
  assert.equal(isFormType(null), false);
  assert.equal(dayOf(Date.parse('2027-03-01T23:59:59.999Z')), '2027-03-01');
  assert.equal(dayOf(Date.parse('2027-03-02T00:00:00Z')), '2027-03-02');
  assert.deepEqual(countMail(undefined, '2027-03-01'), { date: '2027-03-01', count: 1 });
  assert.deepEqual(countMail({ date: '2027-03-01', count: 1 }, '2027-03-01'), { date: '2027-03-01', count: 2 });
  assert.deepEqual(countMail({ date: '2027-02-28', count: 50 }, '2027-03-01'), { date: '2027-03-01', count: 1 });
  assert.equal(countMail({ date: '2027-03-01', count: dailyLimit }, '2027-03-01'), undefined);
  assert.deepEqual(giveBack({ date: '2027-03-01', count: 2 }, '2027-03-01'), { date: '2027-03-01', count: 1 });
  assert.deepEqual(giveBack({ date: '2027-03-01', count: 0 }, '2027-03-01'), { date: '2027-03-01', count: 0 });
  assert.deepEqual(giveBack({ date: '2027-02-28', count: 2 }, '2027-03-01'), { date: '2027-02-28', count: 2 });
});

test('the workflow takes the heading from app-words and waits up to ten minutes', () => {
  const workflow = readFileSync(join(here, '../../.github/workflows/app.yml'), 'utf8');
  assert.match(workflow, /import \{ appWords \} from '\.\/app-words\.ts'/);
  assert.match(workflow, /appWords\.title/);
  assert.match(workflow, /seq 1 40/);
  assert.match(workflow, /sleep 15/);
});

test('the config keeps its limits and leaves the route and MAIL_TO to the dashboard', () => {
  assert.equal(setup.name, 'getsenn-app');
  assert.equal(setup.workers_dev, false);
  assert.equal(setup.preview_urls, false);
  assert.deepEqual(setup.observability, { enabled: false });
  assert.equal(setup.send_metrics, false);
  assert.deepEqual(setup.send_email, [{ name: 'MAIL', allowed_sender_addresses: ['app@getsenn.dev'] }]);
  assert.deepEqual(setup.ratelimits, [{ name: 'PER_ADDRESS', namespace_id: '1001', simple: { limit: 3, period: 60 } }]);
  assert.deepEqual(setup.durable_objects.bindings, [{ name: 'COUNTS', class_name: 'Counts' }]);
  assert.equal(setup.routes, undefined);
  assert.equal(setup.vars, undefined);
  assert.equal(setup.main, 'worker.ts');
});
