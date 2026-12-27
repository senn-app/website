// Adds the public table of the hello to numbers/weeks.json: `node cloudflare/hello/keep.ts`. So the numbers outlive the account at Cloudflare.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Row } from './rules.ts';

const address = 'https://getsenn.dev/hello/weeks.json';
const file = fileURLToPath(new URL('../../numbers/weeks.json', import.meta.url));

function isRow(value: unknown): value is Row {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { week, version, age, count }: Partial<Record<keyof Row, unknown>> = value;
  return typeof week === 'string' && /^\d{4}-W\d\d$/.test(week)
    && typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version)
    && typeof age === 'number' && [1, 2, 3, 4].includes(age)
    && typeof count === 'number' && Number.isSafeInteger(count) && count >= 1;
}

/** Both tables in one. A week that is over never changes, so another number for it is a mistake somewhere. */
export function add(kept: unknown[], online: unknown[]): Row[] {
  const rows = new Map<string, Row>();
  for (const row of [...kept, ...online]) {
    if (!isRow(row)) {
      throw new Error('The table has a row that is none of ours.');
    }
    const { week, version, age, count } = row;
    const key = `${week} ${version} ${age}`;
    const before = rows.get(key);
    if (before && before.count !== count) {
      throw new Error(`${key}: we kept ${before.count}, and online it is ${count}.`);
    }
    rows.set(key, { week, version, age, count });
  }
  return [...rows].sort(([a], [b]) => a < b ? -1 : 1).map(([, row]) => row);
}

/** A table as it comes from outside. Its rows are checked in add. */
function readTable(text: string): { what: string; weeks: unknown[] } {
  const table: unknown = JSON.parse(text);
  if (typeof table !== 'object' || table === null || !('what' in table) || typeof table.what !== 'string' || !('weeks' in table) || !Array.isArray(table.weeks)) {
    throw new Error('This is not our table.');
  }
  return { what: table.what, weeks: table.weeks };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    throw new Error(`${address} answers ${response.status}`);
  }
  const online = readTable(await response.text());
  const kept = existsSync(file) ? readTable(readFileSync(file, 'utf8')).weeks : [];
  const weeks = add(kept, online.weeks);
  if (weeks.length > kept.length) {
    mkdirSync(dirname(file), { recursive: true });
    // One row on a line, so that a change is easy to read.
    writeFileSync(file, `{\n"what": ${JSON.stringify(online.what)},\n"weeks": [\n${weeks.map(row => JSON.stringify(row)).join(',\n')}\n]\n}\n`);
  }
  console.log(`${weeks.length - kept.length} new rows, ${weeks.length} in all.`);
}
