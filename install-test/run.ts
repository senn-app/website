// Tries install.sh against a made-up release: `npm run test-install`. It needs docker and openssl.
// Each test is a container of its own without a network. There, github.com leads to release.ts, with a certificate that
// only the test trusts. So the script runs byte for byte as it goes online, and it needs no way to point it elsewhere.
// `npm run test-install -- FILE` tries another script, to see that a mistake in it is found.
// ONLY=TEXT runs the tests with this text in their name, and SHOW=1 prints what the script said in each.
import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cases, type Case } from './cases.ts';

const here = dirname(fileURLToPath(import.meta.url));
const script = realpathSync(resolve(process.argv[2] ?? join(here, '../install.sh')));
const run = promisify(execFile);

/** Systems with curl, made from the Dockerfile. Every other image is taken as it is. */
const withCurl = ['ubuntu:20.04', 'ubuntu:22.04', 'ubuntu:24.04', 'ubuntu:26.04', 'debian:11', 'debian:12', 'debian:13'];
const image = (system: string) => withCurl.includes(system) ? `senn-install-test:${system.replace(':', '-')}` : system;

// ---- the made-up release ----

const work = mkdtempSync(join(tmpdir(), 'senn-install-test-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => process.exit(1));
}
const test = join(work, 'test');
mkdirSync(test);
for (const file of ['inside.sh', 'release.ts', 'cut.ts', 'stops.ts']) {
  copyFileSync(join(here, file), join(test, file));
}
// If one of them is ever started, it leaves a file that no test expects.
// Each has another size, so that a file that was replaced shows.
for (const [i, name] of ['new-x64', 'new-arm64', 'old-x64'].entries()) {
  writeFileSync(join(test, name), `#!/bin/sh\n# ${name}\n: > "/tmp/started-$$"\nexit 0\n${'#'.repeat(3_000_000 + i)}\n`);
}
const openssl = (...args: string[]) => execFileSync('openssl', args, { cwd: test, stdio: 'pipe' });
openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=Made up for a test', '-keyout', 'ca-key.pem', '-out', 'ca.pem');
openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=Somebody else', '-keyout', 'other-key.pem', '-out', 'other-ca.pem');
openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=github.com', '-keyout', 'key.pem', '-out', 'request.pem');
writeFileSync(join(test, 'names'), 'subjectAltName=DNS:github.com,DNS:release-assets.githubusercontent.com,DNS:getsenn.dev\n');
openssl('x509', '-req', '-in', 'request.pem', '-CA', 'ca.pem', '-CAkey', 'ca-key.pem', '-CAcreateserial', '-days', '2', '-extfile', 'names', '-out', 'cert.pem');

// ---- one test ----

async function tryOne(one: Case) {
  const root = one.account === 0;
  const target = one.target ?? (root ? '/usr/local/bin/senn' : '/home/anna/.local/bin/senn');
  const variables = {
    HOME: root ? '/root' : '/home/anna',
    CURL_CA_BUNDLE: '/test/ca.pem',
    ACCOUNT: String(one.account ?? 1000),
    BEFORE: one.before ?? ':',
    RUN: one.run ?? 'sh < /install.sh',
    AFTER: one.after ?? ':',
    RELEASE: one.release ?? 'good',
    LOOK: one.look ?? '',
    TARGET: target,
    ...one.env,
  };
  // SIGQUIT makes a core dump of each program that it ends. Where the system hands dumps to a program of its own, as at
  // GitHub, 500 stops take many minutes. A limit of 0 does not turn that off, a limit of 1 does (kernel, fs/coredump.c).
  const { stdout } = await run('docker', [
    'run', '--rm', '--init', '--network', 'none', '--memory', '512m', '--ulimit', 'core=1', '--tmpfs', '/out:mode=0755',
    ...['github.com', 'release-assets.githubusercontent.com', 'getsenn.dev'].flatMap(host => ['--add-host', `${host}:127.0.0.1`]),
    '--volume', `${test}:/test:ro`, '--volume', `${script}:/install.sh:ro`, '--volume', `${realpathSync(process.execPath)}:/node:ro`,
    ...Object.entries(variables).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    ...one.docker ?? [], image(one.system ?? 'ubuntu:24.04'), 'sh', '/test/inside.sh',
  ], { timeout: 300_000, maxBuffer: 50_000_000 });
  const [, said = '', code = '', different = '', there = '', after = ''] = stdout.match(/^(.*)=== code\n(.*)\n=== different\n(.*)=== there\n(.*)=== after\n(.*)$/s) ?? [];
  const problems: string[] = [];
  const same = (what: string, is: string, wanted: string) => {
    if (is !== wanted) {
      problems.push(`${what}: ${is || '(nothing)'}\n    and not: ${wanted || '(nothing)'}`);
    }
  };
  same('exit code', code, String(one.code ?? 0));
  for (const text of one.says) {
    if (!said.includes(text)) {
      problems.push(`does not say: ${text}`);
    }
  }
  // After a failure nobody may believe that Senn is there, and after a good run nobody may believe the opposite.
  if (one.speaks !== false && said.includes('Nothing was installed.') === (code === '0')) {
    problems.push(`ends with ${code}, and that does not fit what it says`);
  }
  // Every file and folder that came, went or is another one now, on the whole disk.
  same('different on the disk', different.trim().replace(/ \d+$/gm, ''), (one.different ?? []).join('\n'));
  same('Senn that is there', there.trim(), one.there ?? '');
  same('looked at afterwards', after.trim(), one.finds ?? '');
  return { problems, said };
}

// ---- all of them ----

const started = Date.now();
await Promise.all(withCurl.map(system => run('docker', ['build', '--quiet', '--tag', image(system), '--build-arg', `SYSTEM=${system}`, here])));
let failed = 0;
const chosen = cases.filter(one => one.name.includes(process.env.ONLY ?? ''));
const waiting = [...chosen];
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
  for (let one = waiting.shift(); one; one = waiting.shift()) {
    const { problems, said } = await tryOne(one).catch((e: unknown) => ({ problems: [String(e)], said: '' }));
    console.log(`${problems.length ? 'FAILED' : 'ok    '}  ${one.name}${problems.map(p => `\n  ${p}`).join('')}`);
    if (problems.length || process.env.SHOW) {
      console.log(said.trim().replace(/^/gm, '    | '));
    }
    failed += problems.length ? 1 : 0;
  }
}));
console.log(`${chosen.length - failed} of ${chosen.length} tests are good, after ${Math.round((Date.now() - started) / 1000)} seconds.`);
process.exitCode = failed || !chosen.length ? 1 : 0;
