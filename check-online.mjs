// Checks that a server gives out dist/ exactly as it was built: `node check-online.mjs` for the real address,
// `node check-online.mjs http://127.0.0.1:8787` for `npm run try` in cloudflare/. It only reads.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'dist');
const { site } = JSON.parse(readFileSync(join(here, 'settings.json'), 'utf8'));
const base = process.argv[2] ?? site;
const real = base === site;

/** The headers of headers.txt for an address. It has three kinds of lines: a path, a path with one star, and "  Name: value". */
const rules = readFileSync(join(root, '_headers'), 'utf8').split(/\n(?=\/)/).map(block => {
    const [path, ...lines] = block.trim().split('\n');
    const pattern = new RegExp(`^${path.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return { pattern, headers: lines.map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]) };
});
const get = url => fetch(url, { redirect: 'manual', headers: { 'user-agent': 'getsenn.dev check', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });

async function look() {
    const problems = [];
    const wrong = (where, what) => problems.push(`${where}: ${what}`);
    async function same(url, file, status) {
        const answer = await get(base + url);
        const body = Buffer.from(await answer.arrayBuffer());
        if (answer.status !== status)
            wrong(url, `answers ${answer.status}, not ${status}`);
        if (!body.equals(readFileSync(join(root, file))))
            wrong(url, `is not the file ${file} as it was built`);
        for (const { pattern, headers } of rules)
            if (pattern.test(url))
                for (const [name, value] of headers)
                    if (answer.headers.get(name) !== value)
                        wrong(url, `${name} is "${answer.headers.get(name)}"`);
        // What Cloudflare can add beside the page itself.
        for (const name of ['speculation-rules', 'nel', 'report-to', 'set-cookie'])
            if (answer.headers.has(name))
                wrong(url, `has the header ${name}, which is not ours`);
    }
    async function leads(from, to, status) {
        const answer = await get(from);
        if (answer.status !== status || new URL(answer.headers.get('location') ?? '/', from).href !== to)
            wrong(from, `answers ${answer.status} ${answer.headers.get('location') ?? ''}, not ${status} ${to}`);
    }
    const files = readdirSync(root, { recursive: true }).filter(f => statSync(join(root, f)).isFile() && !['_headers', '404.html'].includes(f));
    for (const file of files)
        await same(`/${file.replaceAll('\\', '/').replace(/(^|\/)index\.html$/, '$1')}`, file, 200);
    await same('/there-is-no-such-page', '404.html', 404);
    await same('/docs/there-is-no-such-page/', '404.html', 404);
    if ((await get(`${base}/_headers`)).status !== 404)
        wrong('/_headers', 'is public');
    if (real) {
        const { host } = new URL(site);
        await leads(`http://${host}/docs/`, `${site}/docs/`, 301);
        await leads(`https://www.${host}/docs/?a=b`, `${site}/docs/?a=b`, 301);
    }
    return { problems, count: files.length };
}

// A new version needs a moment until it is everywhere.
for (let tries = real ? 6 : 1; ; ) {
    const { problems, count } = await look().catch(e => ({ problems: [`${base}: ${e.cause?.message ?? e.message}`] }));
    if (!problems.length || !--tries) {
        console.log(problems.length ? problems.join('\n') : `Good: ${base} gives out ${count} files as they were built, with our headers.`);
        process.exitCode = problems.length ? 1 : 0;
        break;
    }
    await new Promise(done => setTimeout(done, 15_000));
}
