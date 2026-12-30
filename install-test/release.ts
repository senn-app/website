// The made-up release. It runs inside the container of a test, and there github.com leads to it:
// `node release.ts KIND`. KIND says what is wrong with it.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { createServer as createPlainServer } from 'node:http';

const kind = process.argv[2] ?? 'good';
const read = (name: string) => readFileSync(`/test/${name}`);
const sum = (data: Buffer) => createHash('sha256').update(data).digest('hex');

const whole: Record<string, Buffer> = { 'senn-linux-x64': read('new-x64'), 'senn-linux-arm64': read('new-arm64') };
const old: Record<string, Buffer> = { 'senn-linux-x64': read('old-x64'), 'senn-linux-arm64': read('old-x64') };
const nextRelease: Record<string, Buffer> = { 'senn-linux-x64': Buffer.concat([read('new-x64'), Buffer.from('# next\n')]), 'senn-linux-arm64': read('new-arm64') };
const list = (files: Record<string, Buffer>) => Object.entries(files).map(([name, data]) => `${sum(data)}  ${name}\n`);

function sums() {
  const lines = list(whole);
  switch (kind) {
    case 'wrong-sum': return `${sum(Buffer.from('another file'))}  senn-linux-x64\n${lines[1]}`;
    case 'no-line': return lines[1] ?? '';
    case 'double-line': return `${lines[0]}${lines.join('')}`;
    case 'two-sums': return `${sum(Buffer.from('another file'))}  senn-linux-x64\n${lines.join('')}`;
    case 'no-sum': return `not-a-checksum  senn-linux-x64\n${lines[1]}`;
    case 'longer-name': return `${sum(whole['senn-linux-x64']!)}  old/senn-linux-x64\n${lines[1]}`;
    case 'empty-list': return '';
    case 'list-is-a-page': return '<!DOCTYPE html><title>Sign in</title>\n';
    case 'empty-file': return `${sum(Buffer.alloc(0))}  senn-linux-x64\n${lines[1]}`;
    // The last line without its end is still a whole line.
    case 'no-last-newline': return `${lines[1]}${lines[0]?.trim()}`;
    default: return lines.join('');
  }
}

let latestSeen = 0;

/** What an address gives out, or nothing for a 404. */
function file(url: string) {
  const [, where = '', name = ''] = url.match(/^\/senn-app\/senn\/releases\/(latest\/download|download\/v0\.[123]\.0)\/([\w-]+)$/) ?? [];
  if (kind === 'nothing' || !where) {
    return undefined;
  }
  if (where === 'download/v0.1.0') {
    return name === 'SHA256SUMS' ? Buffer.from(list(old).join('')) : old[name];
  }
  if (where === 'download/v0.3.0') {
    return name === 'SHA256SUMS' ? Buffer.from(list(nextRelease).join('')) : nextRelease[name];
  }
  // If a script hits the floating latest/download address directly during a release race, the two files come from different releases.
  if (where === 'latest/download' && kind === 'race') {
    return name === 'SHA256SUMS' ? Buffer.from(sums()) : nextRelease[name];
  }
  if (name === 'SHA256SUMS') {
    return Buffer.from(sums());
  }
  if (kind === 'file-is-a-page') {
    return Buffer.from('<!DOCTYPE html><title>Sign in</title>\n');
  }
  return kind === 'no-file' ? undefined : kind === 'empty-file' ? Buffer.alloc(0) : whole[name];
}

const setup = { key: read('key.pem'), cert: read('cert.pem') };
const assets = 'release-assets.githubusercontent.com';
createServer(setup, (request, response) => {
  const url = request.url ?? '';
  if (request.headers.host === 'getsenn.dev' && url === '/install.sh') {
    response.end(readFileSync('/install.sh'));
    return;
  }
  // GitHub redirects /releases/latest to /releases/tag/vX.Y.Z.
  if (url === '/senn-app/senn/releases/latest') {
    if (kind === 'nothing') {
      response.writeHead(404).end('Not Found');
      return;
    }
    if (kind === 'latest-no-tag') {
      response.writeHead(302, { location: 'https://github.com/senn-app/senn/releases' }).end();
      return;
    }
    if (kind === 'latest-bad-version') {
      response.writeHead(302, { location: 'https://github.com/senn-app/senn/releases/tag/v0.2.0-beta' }).end();
      return;
    }
    if (kind === 'latest-to-http') {
      response.writeHead(302, { location: 'http://github.com/senn-app/senn/releases/tag/v0.2.0' }).end();
      return;
    }
    latestSeen++;
    const tag = kind === 'race' && latestSeen > 1 ? 'v0.3.0' : 'v0.2.0';
    response.writeHead(302, { location: `https://github.com/senn-app/senn/releases/tag/${tag}` }).end();
    return;
  }
  if (/^\/senn-app\/senn\/releases(\/tag\/v0\.[123]\.0(-beta)?)?$/.test(url)) {
    response.writeHead(200, { 'content-length': 0 }).end();
    return;
  }
  const data = file(url);
  if (!data) {
    response.writeHead(404).end('Not Found');
    return;
  }
  // As GitHub does it: the address of the release leads to another host.
  if (request.headers.host !== assets) {
    response.writeHead(302, { location: `${kind === 'to-http' ? 'http' : 'https'}://${assets}${url}` }).end();
    return;
  }
  response.writeHead(200, { 'content-length': data.length });
  if (data.length > 1000 && (kind === 'cut' || kind === 'silent')) {
    response.write(data.subarray(0, data.length / 2), () => {
      if (kind === 'cut') {
        response.destroy();
      }
    });
    return;
  }
  response.end(data);
}).listen(443);
// Whoever asks here got led away from https. The file it gives out is the right one, so only the script can stop it.
createPlainServer((request, response) => {
  const url = request.url ?? '';
  if (/^\/senn-app\/senn\/releases\/tag\//.test(url)) {
    response.writeHead(200, { 'content-length': 0 }).end();
    return;
  }
  response.end(file(url));
}).listen(80);
