// Adds the public table of the hello to numbers/weeks.json: `node cloudflare/hello/keep.mjs`. So the numbers outlive the account at Cloudflare.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const address = 'https://getsenn.dev/hello/weeks.json';
const file = fileURLToPath(new URL('../../numbers/weeks.json', import.meta.url));

/** Both tables in one. A week that is over never changes, so another number for it is a mistake somewhere. */
export function add(kept, online) {
    const rows = new Map();
    for (const { week, version, age, count } of [...kept, ...online]) {
        if (!/^\d{4}-W\d\d$/.test(week) || !/^\d+\.\d+\.\d+$/.test(version) || ![1, 2, 3, 4].includes(age) || !Number.isSafeInteger(count) || count < 1)
            throw new Error('The table has a row that is none of ours.');
        const key = `${week} ${version} ${age}`;
        if (rows.has(key) && rows.get(key).count !== count)
            throw new Error(`${key}: we kept ${rows.get(key).count}, and online it is ${count}.`);
        rows.set(key, { week, version, age, count });
    }
    return [...rows].sort(([a], [b]) => a < b ? -1 : 1).map(([, row]) => row);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (!response.ok)
        throw new Error(`${address} answers ${response.status}`);
    const online = await response.json();
    const kept = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).weeks : [];
    const weeks = add(kept, online.weeks);
    if (weeks.length > kept.length) {
        mkdirSync(dirname(file), { recursive: true });
        // One row on a line, so that a change is easy to read.
        writeFileSync(file, `{\n"what": ${JSON.stringify(String(online.what))},\n"weeks": [\n${weeks.map(row => JSON.stringify(row)).join(',\n')}\n]\n}\n`);
    }
    console.log(`${weeks.length - kept.length} new rows, ${weeks.length} in all.`);
}
