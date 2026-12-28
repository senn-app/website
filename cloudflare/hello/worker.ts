// getsenn.dev/hello: tells Senn the newest version, and counts one up. Nothing about the caller is kept, see ../../README.md.
import { DurableObject } from 'cloudflare:workers';
import { answer, counts, readReleases, week, type Release, type Row } from './rules.ts';

interface Env {
  HELLO: DurableObjectNamespace<Hello>;
}

/** The public table as it was made in the week `before`. */
interface Table {
  before: string;
  text: string;
}

const releaseFile = 'https://github.com/senn-app/senn/releases/latest/download/versions.json';
const minute = 60 * 1000;
const what = 'Weekly check-ins, not installs: how many times a Senn asked for the newest version in that week. '
  + 'A server that is off, offline or has the hello turned off is missing. Anybody can send such a request, so a number can be too high. '
  + 'Weeks are ISO weeks in UTC, and only those that are over. age goes from 1 to 4, for how long it has been since that Senn first told its owner about this: up to 4 weeks, up to 12, up to 52, or longer.';

const reply = (body: string | object, status = 200, more: Record<string, string> = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...more },
});

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname !== '/hello' && pathname !== '/hello/weeks.json') {
      return reply({ error: 'not found' }, 404);
    }
    if (request.method !== 'GET') {
      return reply({ error: 'only GET' }, 405, { allow: 'GET' });
    }
    // One object for everybody: it does one thing after the other, so no count is lost.
    const store = env.HELLO.get(env.HELLO.idFromName('hello'), { locationHint: 'weur' });
    if (pathname === '/hello/weeks.json') {
      return store.weeks().then(table => reply(table), () => reply({ error: 'not now' }, 503));
    }
    // Only these two values go on from here.
    const v = searchParams.get('v') ?? '';
    const age = searchParams.get('age') ?? '';
    return reply(await store.hello(v, age).catch(() => answer(undefined, v)));
  },
} satisfies ExportedHandler<Env>;

export class Hello extends DurableObject<Env> {
  askAgain = 0;
  asking: Promise<void> | undefined;
  storage: DurableObjectStorage;
  releases: Release[] | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.storage = ctx.storage;
    this.storage.sql.exec(`CREATE TABLE IF NOT EXISTS checkins (
      week TEXT NOT NULL, version TEXT NOT NULL, age INTEGER NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY (week, version, age)) WITHOUT ROWID`);
    this.releases = this.storage.kv.get<Release[]>('releases');
  }

  now() {
    return Date.now();
  }

  async hello(v: string, age: string) {
    if (this.now() >= this.askAgain) {
      await (this.asking ??= this.askGitHub().finally(() => {
        this.asking = undefined;
      }));
    }
    if (counts(this.releases, v, age)) {
      try {
        this.storage.sql.exec(`INSERT INTO checkins VALUES (?, ?, ?, 1)
          ON CONFLICT DO UPDATE SET count = count + 1`, week(this.now()), v, Number(age));
      } catch {
        // The free limit of the storage. The answer is worth more than the count.
      }
    }
    return answer(this.releases, v);
  }

  /** Takes the newest list, or stays with the last good one. When it asked is only in memory: a stored time would be the time of a call. */
  async askGitHub() {
    let pause = 5 * minute;
    try {
      // GitHub leads to another host for the file itself. Senn waits 3 seconds for us.
      const response = await fetch(releaseFile, { redirect: 'follow', signal: AbortSignal.timeout(1500) });
      if (!response.ok) {
        throw new Error('no file');
      }
      const releases = readReleases(await response.text());
      if (JSON.stringify(releases) !== JSON.stringify(this.releases)) {
        this.storage.kv.put('releases', releases);
      }
      this.releases = releases;
      pause = 60 * minute;
    } catch {
      // The last good list stays.
    }
    this.askAgain = this.now() + pause;
  }

  /** The public table. It is made once a week and then kept, so that many readers cannot use up the free reads. */
  weeks() {
    const thisWeek = week(this.now());
    let table = this.storage.kv.get<Table>('table');
    if (table?.before !== thisWeek) {
      const weeks = this.storage.sql.exec<Row>('SELECT week, version, age, count FROM checkins WHERE week < ? ORDER BY week, version, age', thisWeek).toArray();
      table = { before: thisWeek, text: JSON.stringify({ what, weeks }) };
      this.storage.kv.put('table', table);
    }
    return table.text;
  }
}
