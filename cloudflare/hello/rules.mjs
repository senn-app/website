// The rules of the hello, without network and storage.

const number = '(?:0|[1-9]\\d{0,4})';
const isVersion = new RegExp(`^${number}\\.${number}\\.${number}$`);

/** Below 0 when a is older than b, above 0 when it is newer. */
function compare(a, b) {
    const [x, y] = [a, b].map(v => v.split('.').map(Number));
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The ISO week in UTC, like 2026-W53. A week belongs to the year of its Thursday. */
export function week(time) {
    const day = new Date(time);
    day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
    const year = day.getUTCFullYear();
    const weeks = Math.floor((day - Date.UTC(year, 0, 1)) / (7 * 24 * 60 * 60 * 1000)) + 1;
    return `${year}-W${String(weeks).padStart(2, '0')}`;
}

/** The file of a release, newest version first. One wrong entry and the whole file is refused. Only versions and yes or no come out. */
export function readReleases(text) {
    const entries = JSON.parse(text);
    if (!Array.isArray(entries) || !entries.length)
        throw new Error('no list');
    if (!entries.every(e => typeof e?.version === 'string' && isVersion.test(e.version) && typeof e.security === 'boolean'))
        throw new Error('a wrong entry');
    if (new Set(entries.map(e => e.version)).size !== entries.length)
        throw new Error('a version twice');
    return entries.map(({ version, security }) => ({ version, security })).sort((a, b) => compare(b.version, a.version));
}

/** What Senn gets. Without a list: null, and it goes on without us. */
export function answer(releases, v) {
    return {
        newest: releases?.[0].version ?? null,
        security: isVersion.test(v) && !!releases?.some(r => r.security && compare(r.version, v) > 0),
    };
}

/** Only a version that was released, and only 1 to 4. */
export const counts = (releases, v, age) => /^[1-4]$/.test(age) && !!releases?.some(r => r.version === v);
