// Stops the script at many moments, from its start to its end, as Ctrl-C does: `node stops.ts SIGNAL`.
import { spawn } from 'node:child_process';
import { copyFileSync, chmodSync, chownSync, readFileSync, readdirSync, rmSync } from 'node:fs';

const signal = process.argv[2] as NodeJS.Signals;
const folder = '/home/anna/.local/bin';
const target = `${folder}/senn`;
const [older, newer] = ['old-x64', 'new-x64'].map(name => readFileSync(`/test/${name}`)) as [Buffer, Buffer];
const putBack = () => {
  copyFileSync('/test/old-x64', target);
  chmodSync(target, 0o755);
  chownSync(target, 1000, 1000);
};

/** Runs it, with a stop after so many milliseconds to all that it started. */
function run(after?: number) {
  return new Promise<{ said: string; time: number }>(done => {
    const start = performance.now();
    const child = spawn('sh', ['/install.sh'], { uid: 1000, gid: 1000, detached: true, env: { ...process.env, HOME: '/home/anna' } });
    let said = '';
    child.stdout.on('data', data => { said += data; });
    child.stderr.on('data', data => { said += data; });
    const timer = after === undefined ? undefined : setTimeout(() => {
      try {
        process.kill(-child.pid!, signal);
      } catch {
        // It has ended already.
      }
    }, after);
    child.on('close', () => {
      clearTimeout(timer);
      done({ said, time: performance.now() - start });
    });
  });
}

putBack();
const { time } = await run();
const times = 500;
const seen = { old: 0, new: 0 };
let wrong = 0;
for (let i = 0; i < times; i++) {
  putBack();
  const { said } = await run(time * 1.05 * i / times);
  const now = readFileSync(target);
  const is = now.equals(older) ? 'old' : now.equals(newer) ? 'new' : 'broken';
  const left = [...readdirSync('/tmp').map(f => `/tmp/${f}`), ...readdirSync(folder).filter(f => f !== 'senn').map(f => `${folder}/${f}`)];
  // Nothing can catch SIGKILL. Then a temporary file stays, but the program is still a whole one.
  const lies = signal !== 'SIGKILL' && (is === 'old' ? said.includes('Senn is installed') : said.includes('Nothing was installed'));
  if (is === 'broken' || lies || (signal !== 'SIGKILL' && left.length)) {
    wrong++;
    console.log(`Stopped at moment ${i}: ${is} ${lies ? 'and it says the opposite' : ''} ${left.join(' ')}\n${said}`);
  } else {
    seen[is]++;
  }
  for (const path of left) {
    rmSync(path, { recursive: true });
  }
}
// What the test itself leaves is the new one.
putBack();
await run();
const good = !wrong && seen.old > 10 && seen.new > 0;
console.log(`${good ? 'Good' : 'WRONG'}: ${times} stops within ${Math.round(time)} ms. The old one was there ${seen.old} times, the new one ${seen.new} times.`);
process.exitCode = good ? 0 : 1;
