// The hello in Cloudflare's own runtime on this machine, without an account: `npm run test-hello` in cloudflare/.
// GitHub and the clock are made up. Everything else is the Worker as it goes online.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare, Response, type Request, type RequestInit } from 'miniflare';
import { add } from './keep.ts';
import { readReleases, week, type Answer, type Row } from './rules.ts';

type GitHub = (request: Request) => Response | Promise<Response>;

const here = fileURLToPath(new URL('.', import.meta.url));
const good = [{ version: '0.3.0', security: false }, { version: '0.10.0', security: false }, { version: '0.3.1', security: true }];
const monday = '2027-03-01T00:00:00Z';

const setup = JSON.parse(readFileSync(join(here, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const clockModule = `
import worker, { Hello as Real } from './worker.ts';
let time;
export class Hello extends Real {
  now() { if (time === 0) throw new Error('the storage is away'); return time; }
  set(to) { time = to; }
  full() { this.storage.sql.exec('DROP TABLE checkins'); }
}
export default {
  async fetch(request, env) {
    const to = request.headers.get('set-clock');
    if (!to) {
      return worker.fetch(request, env);
    }
    const store = env.HELLO.get(env.HELLO.idFromName('hello'));
    await (to === 'full' ? store.full() : store.set(Number(to)));
    return new Response();
  },
};`;

/** The Worker with a clock that the test sets. `github` is what GitHub answers. */
async function start(t: TestContext, github: GitHub = () => Response.json(good)) {
  const folder = mkdtempSync(join(tmpdir(), 'hello-'));
  const asked: { url: string; headers: [string, string][] }[] = [];
  let said = '';
  const box = { github };
  const outside = (request: Request) => {
    asked.push({ url: request.url, headers: [...request.headers] });
    return box.github(request);
  };
  // The runtime reads JavaScript. Node takes the types out, and Wrangler does it for the upload.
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
        env: { HELLO: { type: 'durable-object', worker: setup.name, exportName: 'Hello' } },
        exports: setup.exports,
        manifest: {
          mainModule: 'made-up-clock.js',
          modulesRoot: here,
          modules: { 'made-up-clock.js': { type: 'esm', contents: clockModule }, 'worker.ts': module('worker.ts'), 'rules.ts': module('rules.ts') },
        },
      },
      dev: { stripCfConnectingIp: false, outboundService: { type: 'fetcher', handler: outside } },
    }],
  });
  t.after(async () => {
    await mf.dispose();
    rmSync(folder, { recursive: true, force: true });
  });
  const call = (path: string, init?: RequestInit) => mf.dispatchFetch(`https://getsenn.dev${path}`, init);
  const hello = async (query: string, init?: RequestInit) => await (await call(`/hello${query}`, init)).json() as Answer;
  const clock = (time: string) => call('/', { headers: { 'set-clock': String(Date.parse(time)) } });
  await clock(monday);
  const publicTable = async () => await (await call('/hello/weeks.json')).json() as { what: string; weeks: Row[] };
  const full = () => call('/', { headers: { 'set-clock': 'full' } });
  return { mf, folder, asked, box, call, hello, clock, full, publicTable, said: () => said, table: async () => (await publicTable()).weeks };
}

test('answers with the newest version, and counts one row up', async t => {
  const { hello, table, publicTable, clock, call } = await start(t);
  assert.deepEqual(await hello('?v=0.3.0&age=2'), { newest: '0.10.0', security: true });
  assert.deepEqual(await hello('?v=0.3.0&age=2'), { newest: '0.10.0', security: true });
  assert.deepEqual(await hello('?v=0.3.1&age=2'), { newest: '0.10.0', security: false });
  assert.deepEqual(await hello('?v=0.10.0&age=4'), { newest: '0.10.0', security: false });
  assert.deepEqual(await table(), [], 'a week that is not over is not public');
  await clock('2027-03-08T00:00:00Z');
  assert.deepEqual(await table(), [
    { week: '2027-W09', version: '0.10.0', age: 4, count: 1 },
    { week: '2027-W09', version: '0.3.0', age: 2, count: 2 },
    { week: '2027-W09', version: '0.3.1', age: 2, count: 1 },
  ]);
  const answer = await call('/hello/weeks.json');
  assert.match((await publicTable()).what, /^Weekly check-ins, not installs/);
  assert.equal(answer.headers.get('cache-control'), 'no-store');
  assert.equal((await call('/hello')).headers.get('cache-control'), 'no-store');
});

test('knows the ISO week, also at the turn of the year', () => {
  for (const [time, expected] of [
    ['2026-12-27T23:59:59.999Z', '2026-W52'], ['2026-12-28T00:00:00Z', '2026-W53'],
    ['2027-01-03T23:59:59.999Z', '2026-W53'], ['2027-01-04T00:00:00Z', '2027-W01'],
    ['2027-01-07T23:59:59Z', '2027-W01'], ['2024-12-30T00:00:00Z', '2025-W01'], ['2028-02-29T12:00:00Z', '2028-W09'],
  ] as const) {
    assert.equal(week(Date.parse(time)), expected, time);
  }
});

test('starts a new row at the turn of the week and of the year', async t => {
  const { hello, table, clock } = await start(t);
  await clock('2027-01-03T23:59:59.999Z');
  await hello('?v=0.3.0&age=1');
  await clock('2027-01-04T00:00:00Z');
  await hello('?v=0.3.0&age=1');
  assert.deepEqual(await table(), [{ week: '2026-W53', version: '0.3.0', age: 1, count: 1 }]);
  await clock('2027-01-11T00:00:00Z');
  assert.deepEqual((await table()).map(r => [r.week, r.count]), [['2026-W53', 1], ['2027-W01', 1]]);
});

test('answers wrong input, and counts nothing', async t => {
  const { hello, table, clock, call } = await start(t);
  const newest = '0.10.0';
  for (const query of ['', '?v=0.3.0', '?v=0.3.0&age=', '?v=0.3.0&age=0', '?v=0.3.0&age=5', '?v=0.3.0&age=1.5', '?v=0.3.0&age=11', '?v=0.3.0&age=%201', '?v=0.3.0&age=1%0A']) {
    assert.equal((await hello(query)).newest, newest, query);
  }
  for (const v of ['', 'visit-my-site', '0.3', '0.3.0.0', '00.3.0', '0.3.0-dev', 'v0.3.0', '0.3.0%0A', "0.3.0'--", '9'.repeat(5000)]) {
    assert.deepEqual(await hello(`?v=${v}&age=1`), { newest, security: false }, v);
  }
  assert.deepEqual(await hello('?v=0.2.9&age=1'), { newest, security: true }, 'well written, but never released');
  assert.deepEqual(await hello('?v=9.9.9&age=1'), { newest, security: false });
  assert.equal((await call('/hello?v=0.3.0&age=1', { method: 'POST' })).status, 405);
  assert.equal((await call('/hello?v=0.3.0&age=1', { method: 'HEAD' })).status, 405);
  for (const path of ['/hello/', '/hello-there', '/hello/weeks.json/', '/hello/x?v=0.3.0&age=1']) {
    assert.equal((await call(path)).status, 404, path);
  }
  await clock('2027-03-08T00:00:00Z');
  assert.deepEqual(await table(), []);
});

test('without a release file Senn goes on without it, and nothing is counted', async t => {
  const { hello, table, clock } = await start(t, () => new Response('Not Found', { status: 404 }));
  assert.deepEqual(await hello('?v=0.3.0&age=1'), { newest: null, security: false });
  await clock('2027-03-08T00:00:00Z');
  assert.deepEqual(await table(), []);
});

test('Senn gets an answer when the storage takes nothing more, or is away', async t => {
  const { hello, clock, full, call } = await start(t);
  await full();
  assert.deepEqual(await hello('?v=0.3.0&age=1'), { newest: '0.10.0', security: true });
  await clock('1970-01-01T00:00:00Z');
  assert.deepEqual(await hello('?v=0.3.0&age=1'), { newest: null, security: false });
  const table = await call('/hello/weeks.json');
  assert.equal(table.status, 503);
  assert.deepEqual(await table.json(), { error: 'not now' });
});

test('a broken release file is refused as a whole, and the last good one stays', async t => {
  const { hello, clock, box, asked } = await start(t);
  await hello('');
  let hour = 0;
  for (const broken of ['', '<html>', 'null', '{}', '[]', '[null]', '[{"version":"0.11.0"}]', '[{"version":"0.11.0","security":"no"}]',
    '[{"version":"0.11.0","security":false},{"version":"Read this!","security":true}]',
    '[{"version":"0.11.0","security":false},{"version":"0.11.0","security":true}]']) {
    assert.throws(() => readReleases(broken), Error, broken);
    box.github = () => new Response(broken);
    await clock(`2027-03-02T${String(hour += 2).padStart(2, '0')}:00:00Z`);
    const before = asked.length;
    assert.deepEqual(await hello('?v=0.3.0&age=1'), { newest: '0.10.0', security: true }, broken);
    assert.equal(asked.length, before + 1, 'asked again');
  }
  box.github = () => Response.json([...good, { version: '0.11.0', security: false, title: 'Read this!' }]);
  await clock('2027-03-03T00:00:00Z');
  assert.deepEqual(await hello('?v=0.3.0&age=1'), { newest: '0.11.0', security: true }, 'and more in the file does not reach the answer');
});

test('asks GitHub once an hour, after a failure in 5 minutes, and does not wait for it long', async t => {
  const { hello, clock, box, asked } = await start(t);
  await Promise.all(Array.from({ length: 20 }, () => hello('')));
  await clock('2027-03-01T00:59:59Z');
  await hello('');
  assert.equal(asked.length, 1);
  box.github = () => new Promise(done => setTimeout(done, 3000, new Response('late')));
  await clock('2027-03-01T01:00:00Z');
  const begin = Date.now();
  assert.equal((await hello('')).newest, '0.10.0');
  assert.ok(Date.now() - begin < 2500, 'Senn waits 3 seconds');
  await clock('2027-03-01T01:04:59Z');
  await hello('');
  assert.equal(asked.length, 2);
  await clock('2027-03-01T01:05:00Z');
  box.github = () => Response.json(good);
  await hello('');
  assert.equal(asked.length, 3);
});

test('follows GitHub to the host with the file', async t => {
  const { hello, asked } = await start(t, request => request.url.startsWith('https://github.com/')
    ? new Response(null, { status: 302, headers: { location: 'https://release-assets.example.org/versions.json' } })
    : Response.json(good));
  assert.equal((await hello('')).newest, '0.10.0');
  assert.deepEqual(asked.map(a => a.url), ['https://github.com/senn-app/senn/releases/latest/download/versions.json', 'https://release-assets.example.org/versions.json']);
});

test('two calls at the same time are two', async t => {
  const { hello, table, clock } = await start(t);
  await Promise.all(Array.from({ length: 200 }, (_, i) => hello(`?v=0.3.0&age=${i % 2 + 1}`)));
  await clock('2027-03-08T00:00:00Z');
  assert.deepEqual((await table()).map(r => r.count), [100, 100]);
});

test('address, user agent and country are nowhere afterwards', async t => {
  const { mf, folder, asked, call, hello, table, clock, said, box } = await start(t);
  const marks = ['203.0.113.77', 'agent-of-somebody', 'Liechtenstein', 'cookie-of-somebody', 'words-of-somebody'];
  const init = {
    headers: { 'cf-connecting-ip': marks[0], 'x-forwarded-for': marks[0], 'x-real-ip': marks[0], 'user-agent': marks[1], 'cf-ipcountry': marks[2], cookie: marks[3] },
    cf: { country: marks[2] },
  };
  const heard: string[] = [];
  for (const path of ['/hello?v=0.3.0&age=1', `/hello?v=${marks[4]}&age=1`, `/hello?v=0.3.0&age=${marks[4]}`, `/hello/${marks[4]}`, '/hello/weeks.json']) {
    const answer = await call(path, init);
    heard.push(await answer.text(), JSON.stringify([...answer.headers]));
  }
  box.github = () => {
    throw new Error('GitHub is away');
  };
  await clock('2027-03-08T00:00:00Z');
  heard.push(JSON.stringify(await hello('?v=0.3.0&age=1', init)), JSON.stringify(await table()));
  await mf.dispose();
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).map(f => join(folder, f)).filter(f => statSync(f).isFile());
  const stored = files.map(f => readFileSync(f, 'latin1')).join('\n');
  assert.ok(stored.includes('2027-W09') && stored.includes('0.3.0'), 'this is where the table is');
  for (const mark of marks) {
    for (const [where, text] of Object.entries({ storage: stored, answers: heard.join('\n'), GitHub: JSON.stringify(asked), output: said() })) {
      assert.ok(!text.includes(mark), `${mark} is in: ${where}`);
    }
  }
});

test('the kept numbers only grow, and take no foreign row', () => {
  const row = (week: string, count: unknown, more: Record<string, unknown> = {}) => ({ week, version: '0.3.0', age: 1, count, ...more });
  const old = [row('2026-W52', 3), row('2026-W53', 4)];
  assert.deepEqual(add(old, [row('2026-W53', 4), row('2027-W01', 5, { note: 'x' })]), [...old, row('2027-W01', 5)]);
  assert.deepEqual(add(old, []), old, 'a new and empty account takes nothing away');
  assert.throws(() => add(old, [row('2026-W53', 9)]), /we kept 4, and online it is 9/);
  for (const wrong of [row('today', 1), row('2027-W01', 0), row('2027-W01', '7'), row('2027-W01', 1, { version: 'Read this!' }), row('2027-W01', 1, { age: 5 }), row('2027-W01', 1, { week: ['2027-W01'] }), null]) {
    assert.throws(() => add([], [wrong]), /none of ours/);
  }
});
