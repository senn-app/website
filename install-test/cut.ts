// Gives a shell the script cut off after each byte. Nothing may run: `node cut.ts SHELL`.
// The shell finds no command at all. So whatever it would start, it complains, and then we know.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const [name = '', ...options] = process.argv.slice(2);
const shell = ['/bin', '/usr/bin'].map(folder => `${folder}/${name}`).find(existsSync) ?? '';
const script = readFileSync('/install.sh');
const opens = script.indexOf('\n{\n') + 2;
let wrong = 0;
// Without its last line break the script is whole.
for (let length = 0; length < script.length - 1; length++) {
  const { status, stdout, stderr } = spawnSync(shell, options, { input: script.subarray(0, length), env: { PATH: '/nowhere' }, encoding: 'utf8' });
  // After a syntax error, bash repeats the line that it is in.
  const strange = stderr.split('\n').filter(line => line && !/syntax error|unexpected|unterminated|^\S+: line \d+: `.*'$/i.test(line));
  // From the first bracket on, the shell also has to say that something is wrong.
  if (stdout || strange.length || (status === 0) !== (length < opens)) {
    wrong++;
    console.log(`Cut after ${length} bytes, exit code ${status}: ${stdout}${strange.join(' ')}`);
  }
}
console.log(wrong || !opens || !shell ? `WRONG at ${wrong} places` : `Good: ${script.length - 1} places, and nothing ran.`);
process.exitCode = wrong || !opens || !shell ? 1 : 0;
