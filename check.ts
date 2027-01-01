// Checks what build.ts made: `node check.ts` for dist/, `node check.ts made-up-preview` for the other one.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HtmlValidate } from 'html-validate';
import { appWords } from './app-words.ts';
import { headersFor } from './headers.ts';
import help from './help.json' with { type: 'json' };
import { portalRule } from './portal.ts';
import portalFrom from './portal/from.json' with { type: 'json' };
import realRelease from './release.json' with { type: 'json' };
import madeUpRelease from './release.made-up.json' with { type: 'json' };
import settings from './settings.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, process.argv[2] ?? 'dist');
const program = resolve(here, process.env.SENN_PROGRAM || settings.program);
const problems: string[] = [];
const wrong = (where: string, what: string) => {
  problems.push(`${where}: ${what}`);
};

const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => statSync(join(root, f)).isFile());
const pages = new Map(files.filter(f => f.endsWith('.html')).map(f => [f, readFileSync(join(root, f), 'utf8')]));
const at = (url: string) => url.endsWith('/') ? `${url.slice(1)}index.html` : url.slice(1);

/** The example of the portal. It is built elsewhere and has its own part below. */
const portalFile = 'portal/index.html';
const portal = readFileSync(join(root, portalFile), 'utf8');
/** What it can show with ?data=, by name. */
const portalData = Object.keys(JSON.parse(portal.match(/<script type="application\/json"[^>]* id="files">(.*?)<\/script>/s)?.[1] ?? '{}'));

const validator = new HtmlValidate({ extends: ['html-validate:standard'], rules: { 'no-inline-style': 'error', 'long-title': 'off', 'require-sri': 'off' } });
for (const [file, html] of pages) {
  if (file === portalFile) {
    continue;
  }
  for (const result of (await validator.validateString(html)).results) {
    for (const m of result.messages) {
      wrong(`${file}:${m.line}`, `${m.ruleId}: ${m.message}`);
    }
  }
  // Links inside the site, with the part after #.
  for (const [, attribute, url = ''] of html.matchAll(/\s(href|src|srcset|poster)="([^"]*)"/g)) {
    if (/^(https?:|mailto:)/.test(url)) {
      if (attribute !== 'href') {
        wrong(file, `loads ${url}`);
      }
      continue;
    }
    // The Worker of the hello answers there, not this site.
    if (url === '/hello/weeks.json') {
      continue;
    }
    const [address = '', anchor] = url.split('#');
    const [path = '', query] = address.split('?');
    if (query !== undefined && !(path === '/portal/' && portalData.some(name => query === `data=${name}`))) {
      wrong(file, `links to ${url}, and nothing there knows what stands after the ?`);
    }
    const target = path === '' ? file : at(path);
    if (!files.includes(target)) {
      wrong(file, `links to ${url}, which is not there`);
    } else if (anchor && !pages.get(target)?.includes(` id="${anchor}"`)) {
      wrong(file, `links to ${url}, and there is no such place on that page`);
    }
  }
  for (const [tag] of html.matchAll(/<link [^>]*>/g)) {
    if (/https?:/.test(tag) && !tag.includes('rel="canonical"')) {
      wrong(file, `loads from outside: ${tag}`);
    }
  }
  if (/<script(?![^>]*\ssrc=)|\son\w+="|\sstyle="|<style/.test(html)) {
    wrong(file, 'has an inline script or style');
  }
  const title = html.match(/<title>(.*?)</)?.[1];
  for (const [other, text] of pages) {
    if (other < file && text.includes(`<title>${title}<`)) {
      wrong(file, `has the title of ${other}`);
    }
  }
}
// The same for the pages as plain text.
for (const file of files.filter(f => f.endsWith('.md'))) {
  for (const [, url = ''] of readFileSync(join(root, file), 'utf8').matchAll(/\]\(([^)\s]+)\)/g)) {
    const [path = ''] = url.split('#');
    if (!/^(https?:|mailto:|#)/.test(url) && !files.includes(posix.join(posix.dirname(file), path))) {
      wrong(file, `links to ${url}, which is not there`);
    }
  }
}
for (const file of files.filter(f => /\.(css|js|svg)$/.test(f))) {
  if (/https?:\/\/(?!www\.w3\.org\/)/.test(readFileSync(join(root, file), 'utf8'))) {
    wrong(file, 'names another host');
  }
}

// Every file in help/ must be listed in help.json, and every entry there must have its file and built page.
const helpFiles = readdirSync(join(here, 'help'), { recursive: true, encoding: 'utf8' })
  .filter(f => statSync(join(here, 'help', f)).isFile())
  .map(f => `help/${f.replaceAll('\\', '/')}`);
const listedHelp = help.map(p => p.file);
for (const file of helpFiles.filter(f => !listedHelp.includes(f))) {
  wrong(file, 'is in help/ but not in help.json');
}
for (const entry of help) {
  if (!helpFiles.includes(entry.file)) {
    wrong('help.json', `${entry.file} is not there`);
  }
  if (!files.includes(at(entry.url))) {
    wrong('help.json', `${entry.url} was not built`);
  }
}

// Every address that starts with /hello belongs to the other Worker, see cloudflare/hello/.
for (const file of files.filter(f => f.startsWith('hello'))) {
  wrong(file, 'nobody can reach it, the hello answers there');
}

// The example of the portal: the file as it came, and a rule that lets its own script and style run, and no other.
if (createHash('sha256').update(readFileSync(join(root, portalFile))).digest('hex') !== portalFrom.sha256) {
  wrong(portalFile, 'is not the file that portal/from.json names');
}
const { rule, problems: looser } = portalRule(portal);
for (const problem of looser) {
  wrong(portalFile, problem);
}

// People run this one on their servers, often as root. It has to be the script that stands here, byte for byte.
const installFile = 'install.sh';
if (!files.includes(installFile)) {
  wrong(installFile, 'is not there');
} else if (!readFileSync(join(root, installFile)).equals(readFileSync(join(here, installFile)))) {
  wrong(installFile, 'is not the one of this repository, byte for byte');
}

// It refuses an older glibc than the program promises. The program has that number in one place.
const refuses = readFileSync(join(here, installFile), 'utf8').match(/^oldest_minor=(\d+)$/m)?.[1];
const promised = readFileSync(join(program, '.github/scripts/glibc.sh'), 'utf8').match(/^promised=2\.(\d+)$/m)?.[1];
if (!refuses || refuses !== promised) {
  wrong(installFile, `takes glibc from 2.${refuses ?? '?'} on, and the program promises 2.${promised ?? '?'} in .github/scripts/glibc.sh`);
}

/** A page that has to be there. Without it, nothing below could be checked. */
function need(file: string) {
  const html = pages.get(file);
  if (html === undefined) {
    throw new Error(`No ${file} in ${root}`);
  }
  return html;
}

const front = need('index.html');
const madeUp = front.includes('<p class="made-up">');
const { version } = madeUp ? madeUpRelease : realRelease;

// The pages that are neither docs of the program nor help, beside the front page and the app. None of them may get lost.
const own = ['/install/', '/ai/', '/privacy/', '/legal/', '/docs/first-look/'];
for (const url of own) {
  if (!files.includes(at(url))) {
    wrong(at(url), 'is not there');
  }
}

// The preview has no headers. It never goes online.
if (!madeUp) {
  const text = readFileSync(join(root, '_headers'), 'utf8');
  for (const line of text.split('\n').filter(l => l.length > 2000)) {
    wrong('_headers', `a line has ${line.length} characters, and Cloudflare takes 2,000: ${line.slice(0, 40)}`);
  }
  const policy = (url: string) => headersFor(text, url).get('content-security-policy');
  if (policy('/portal/') !== `${rule}; frame-ancestors 'none'`) {
    wrong('_headers', `the rule for /portal/ is not the one in ${portalFile}`);
  }
  if (policy('/portal/there-is-no-such-page') !== policy('/')) {
    wrong('_headers', 'the rule of the example goes further than /portal/, and our page for a wrong address would lose its look there');
  }
  if (headersFor(text, `/${installFile}`).get('content-type') !== 'text/plain; charset=utf-8') {
    wrong('_headers', `does not say that ${installFile} is plain text, and a browser would not show it`);
  }
  if (headersFor(text, '/portal/').get('x-robots-tag') !== 'noindex') {
    wrong('_headers', 'lets a search find /portal/, with its made-up server');
  }
  const ownPolicy = ['app/index.html', 'app/thanks/index.html', 'app/again/index.html'];
  for (const file of files.filter(f => f !== '_headers' && f !== portalFile && !ownPolicy.includes(f))) {
    if (policy(`/${file.replace(/(^|\/)index\.html$/, '$1')}`) !== policy('/')) {
      wrong('_headers', `another rule for ${file} than for the product page`);
    }
  }
  const rootPolicy = policy('/') ?? '';
  const withoutScriptAndMedia = (value: string) => value.replace("script-src 'self'", "script-src 'none'").replace("media-src 'self'", "media-src 'none'");
  const appPolicy = withoutScriptAndMedia(rootPolicy).replace("form-action 'none'", "form-action 'self'");
  if (policy('/app/') !== appPolicy) {
    wrong('_headers', "the rule for /app/ is not the rule of the product page with form-action 'self', script-src 'none' and media-src 'none'");
  }
  for (const url of ['/app/', '/app/thanks/', '/app/again/']) {
    const value = policy(url) ?? '';
    if (!value.includes("script-src 'none'") || !value.includes("media-src 'none'")) {
      wrong('_headers', `${url} does not close scripts and media`);
    }
  }
  if (headersFor(text, '/app/').get('referrer-policy') !== 'same-origin') {
    wrong('_headers', 'the rule for /app/ does not keep requests to our origin, and its form would send Origin: null');
  }
  if (headersFor(text, '/').get('referrer-policy') !== 'no-referrer') {
    wrong('_headers', 'the rule for / does not keep no-referrer');
  }
  for (const url of ['/app/thanks/', '/app/again/']) {
    if (policy(url) !== withoutScriptAndMedia(rootPolicy)) {
      wrong('_headers', `${url} does not keep the rule of the product page with only scripts and media closed`);
    }
    if (headersFor(text, url).get('x-robots-tag') !== 'noindex') {
      wrong('_headers', `lets a search find ${url}`);
    }
  }
  const sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  if (sitemap.includes('/portal')) {
    wrong('sitemap.xml', 'names the example of the portal');
  }
  if (!sitemap.includes(`<loc>${settings.site}/app/</loc>`)) {
    wrong('sitemap.xml', 'does not name /app/');
  }
  if (sitemap.includes('/app/thanks') || sitemap.includes('/app/again')) {
    wrong('sitemap.xml', 'names a page of the app that is noindex');
  }
  for (const url of own) {
    if (!sitemap.includes(`<loc>${settings.site}${url}</loc>`)) {
      wrong('sitemap.xml', `does not name ${url}`);
    }
  }
  for (const entry of help) {
    if (!sitemap.includes(`<loc>${settings.site}${entry.url}</loc>`)) {
      wrong('sitemap.xml', `does not name ${entry.url}`);
    }
  }
}

for (const file of ['index.html', ...own.map(at)]) {
  const html = pages.get(file) ?? '';
  if (/[—!]/.test(html.replace(/<!DOCTYPE/, '')) || /\p{Extended_Pictographic}/u.test(html)) {
    wrong(file, 'has an em dash, an exclamation mark or an emoji');
  }
}
const privacyFile = at('/privacy/');
if (!pages.get(privacyFile)?.includes(appWords.privacyLine)) {
  wrong(privacyFile, 'does not say what happens to an email from getsenn.dev/app');
}
if (!pages.get(privacyFile)?.includes("for up to 31 days. That goes for Senn's weekly question too.")) {
  wrong(privacyFile, "does not say right after the 31 days that they go for Senn's weekly question too");
}

// The button at the top of the page leads to #install, and /#install and /#privacy are old addresses of ours.
for (const id of ['install', 'privacy']) {
  if (!front.includes(` id="${id}"`)) {
    wrong('index.html', `has no id="${id}", and there are links to /#${id}`);
  }
}
if (!front.includes("It doesn't fix anything yet")) {
  wrong('index.html', `does not say "It doesn't fix anything yet"`);
}

// The front page has the doors twice: a drawing and a card for a wide screen, and a map for a phone. Both say and ask the same.
const [oneQuestion = '', otherQuestion = '', ...moreQuestions] = [...front.matchAll(/<fieldset class="pick">.*?<\/fieldset>/gs)].map(([question]) => question);
const buttonName = (question: string) => question.match(/ name="([^"]+)"/)?.[1] ?? '';
const withoutName = (question: string) => question.replaceAll(`"${buttonName(question)}`, '"');
if (!otherQuestion || moreQuestions.length) {
  wrong('index.html', 'must have the question twice: in the card, and in the door of the database');
} else if (withoutName(oneQuestion) !== withoutName(otherQuestion)) {
  wrong('index.html', 'the question in the card and the one in the door do not say the same');
} else if (buttonName(oneQuestion) === buttonName(otherQuestion)) {
  wrong('index.html', 'the two questions share the name of their buttons, and an answer to one would change the other');
}
const drawing = front.match(/<svg class="doors on-wide".*?<\/svg>/s)?.[0] ?? '';
const map = front.match(/<div class="map on-phone">.*?<\/ul>/s)?.[0] ?? '';
const withClass = (html: string, name: string) => [...html.matchAll(new RegExp(` class="${name}">([^<]+)<`, 'g'))].map(([, text]) => text).join(', ');
if (withClass(drawing, 'name').split(', ').length !== 3) {
  wrong('index.html', `the drawing names ${withClass(drawing, 'name') || 'no doors'}, and not three`);
}
for (const name of ['name', 'state']) {
  if (withClass(drawing, name) !== withClass(map, name)) {
    wrong('index.html', `the doors of the drawing say "${withClass(drawing, name)}", and those of the map for a phone "${withClass(map, name)}"`);
  }
}
const label = drawing.match(/ aria-label="([^"]+)"/)?.[1];
if (!label || !map.includes(`<p class="unseen">${label}</p>`)) {
  wrong('index.html', 'the map for a phone has not the description of the drawing');
}
if ([...front.matchAll(/<svg\b[^>]*>/g)].some(([tag]) => !drawing.startsWith(tag) && !tag.includes('aria-hidden="true"'))) {
  wrong('index.html', 'has a second drawing, and a phone has the map');
}

// The three pages of the app: the form works without JavaScript, and the two pages after it stay out of search.
const app = pages.get('app/index.html');
if (app === undefined) {
  wrong('app/index.html', 'is not there');
} else {
  for (const part of ['action="/app/send"', 'method="post"', 'type="email"', 'required', 'autocomplete="email"', 'maxlength="254"', 'aria-describedby="email-hint"', 'id="email-hint"', 'for="email"', 'id="email"', 'name="website"', 'autocomplete="off"', 'name="email"', 'type="submit"', `<a href="/privacy/">${appWords.privacy}</a></p>`]) {
    if (!app.includes(part)) {
      wrong('app/index.html', `has no ${part}`);
    }
  }
  for (const part of [appWords.title, appWords.intro, appWords.label, appWords.hint, appWords.button, appWords.small, appWords.privacy]) {
    if (!app.includes(part)) {
      wrong('app/index.html', `has no "${part}"`);
    }
  }
  if (/<script\b/.test(app)) {
    wrong('app/index.html', 'has a script, and the page works without one');
  }
}
for (const [file, heading] of [['app/thanks/index.html', appWords.thanks.title], ['app/again/index.html', appWords.again.title]] as const) {
  const html = pages.get(file);
  if (html === undefined) {
    wrong(file, 'is not there');
  } else {
    if (!html.includes('<h1>' + heading + '</h1>')) {
      wrong(file, `has no heading "${heading}"`);
    }
    if (!html.includes('<meta name="robots" content="noindex">')) {
      wrong(file, 'does not say noindex');
    }
  }
}
if (!pages.get('app/thanks/index.html')?.includes(appWords.thanks.text)) {
  wrong('app/thanks/index.html', 'does not say that I will write when it can be installed');
}
const again = pages.get('app/again/index.html');
const againText = `<a href="/app/">${appWords.again.before}</a>${appWords.again.between}<a href="mailto:${appWords.again.address}">${appWords.again.address}</a>${appWords.again.after}`;
if (!again?.includes(againText)) {
  wrong('app/again/index.html', 'does not say how to try again or write');
}

// The legal page names the Python logo while any page shows the film.
const filmIsOn = [...pages].some(([file, html]) => file !== portalFile && html.includes('/film/'));
if (filmIsOn && !pages.get('legal/index.html')?.includes('The Python logo in the film is a trademark of the Python Software Foundation.')) {
  wrong('legal/index.html', 'does not say that the Python logo in the film is a trademark of the Python Software Foundation while the film is on the site');
}

// Both typefaces' copyright lines stay in the one licence file.
const fontLicenseFile = 'fonts/LICENSE.txt';
if (!files.includes(fontLicenseFile)) {
  wrong(fontLicenseFile, 'is not there');
} else {
  const fontLicense = readFileSync(join(root, fontLicenseFile), 'utf8');
  for (const kind of ['next', 'mono']) {
    const copyright = readFileSync(join(here, `node_modules/@fontsource-variable/atkinson-hyperlegible-${kind}/LICENSE`), 'utf8').split('\n', 1)[0] ?? '';
    if (!fontLicense.includes(copyright)) {
      wrong(fontLicenseFile, `does not have the ${kind} copyright line`);
    }
  }
}

// Every page has the whole footer. On the front page, the link to the privacy page is also the place /#privacy.
const footer = (file: string) => `<footer class="bottom">
<a class="mail" href="mailto:hello@getsenn.dev">hello@getsenn.dev</a>
<a href="/app/">App</a>
<a href="/docs/">Docs</a>
<a${file === 'index.html' ? ' id="privacy"' : ''} href="/privacy/">Privacy</a>
<a href="/legal/">Legal</a>
<a href="${settings.repository}/blob/${settings.branch}/SECURITY.md">Found a security problem?</a>
</footer>`;
for (const [file, html] of pages) {
  if (file !== portalFile && !html.includes(footer(file))) {
    wrong(file, 'does not have the whole footer: hello@getsenn.dev, App, Docs, Privacy, Legal and "Found a security problem?"');
  }
}

/** All a first visit to a page can load, not packed, with both sizes of each sketch. A film with preload="none" waits for a click, so only its poster counts. */
function firstVisit(file: string) {
  const html = need(file);
  const lazy = new Set([...html.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/g)]
    .filter(([, attributes = '']) => /\bpreload="none"/.test(attributes))
    .flatMap(([, attributes = '', inner = '']) => [...`${attributes} ${inner}`.matchAll(/\s(?:src|href)="(\/[^"#]+\.\w+)"/g)].map(([, url = '']) => at(url))));
  const first = [file, 'favicon.ico', ...[...html.matchAll(/\s(?:src|srcset|href|poster)="(\/[^"#]+\.\w+)"/g)].map(([, url = '']) => at(url))].filter(f => !lazy.has(f)).concat('fonts/atkinson-mono.woff2');
  return [...new Set(first)].reduce((sum, f) => sum + (existsSync(join(root, f)) ? statSync(join(root, f)).size : 0), 0);
}
const lookFile = at('/docs/first-look/');
const sizes = ['index.html', lookFile].map(file => ({ file, size: firstVisit(file) }));
for (const { file, size } of sizes.filter(s => s.size > 300_000)) {
  wrong(file, `a first visit loads ${size} bytes`);
}

// Every line of the example is one that the program can print, to its end.
const source = (name: string) => readFileSync(join(program, 'src/Checkup', name), 'utf8');
const rules = source('Rules/RuleTable.cs');
const probes = readdirSync(join(program, 'src/Checkup/Probes')).map(f => source(`Probes/${f}`));
const wording = source('Notes/Wording.en.txt').split('\n').filter(l => /^[\w.-]+ = /.test(l)).map(l => {
  const [key, text] = [l.slice(0, l.indexOf(' = ')), l.slice(l.indexOf(' = ') + 3)];
  return { key, text, pattern: new RegExp(`^${text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.+)')}$`) };
});
/** "area: why.", and after it what would help, when the program knows that. In the code of the probe it stands right after the reason. */
function unseen(line: string) {
  const [, area, why, rest] = line.match(/^(.+?): (.+?)\.(?: (.+))?$/) ?? [];
  const probe = area && probes.find(p => p.includes(`Title => "${area}"`));
  if (!probe) {
    return false;
  }
  const after = probe.split(`"${why}", `).slice(1).map(code => {
    const [, text, name] = code.match(/^(?:"([^"]*)"|(\w+))[,)]/) ?? [];
    return name === 'null' ? '' : text ?? probe.match(new RegExp(`const string ${name} =\\s*"([^"]*)"`))?.[1];
  });
  return after.includes(rest ?? '');
}
const said = (line: string, keys: RegExp) => wording.some(w => keys.test(w.key) && w.pattern.test(line));
const example = readFileSync(join(here, 'example-note.md'), 'utf8');
/** The findings under "Everything we saw", with their whole id. */
const seen = [...example.matchAll(/^- `([0-9a-f]{16})` (.+)$/gm)].map(([, id = '', title = '']) => ({ id, title }));
/** The line that says how to answer, two sentences of the program. It puts the first finding into the first one. */
const how = ['yours.how', 'yours.how.ids'].map(key => wording.find(w => w.key === key)?.text).join(' ')
  .replace('{command}', `\`senn answer ${example.match(/^1\. `(\w+)`/m)?.[1]} intended\``);
for (const line of example.split('\n').filter(l => l.trim())) {
  const text = line.replace(/^(#+|\d+\.|-)? */, '');
  let good: boolean;
  if (/^ *(What to do|After that): /.test(line)) {
    good = rules.includes(`"${text.replace(/^.*?: /, '')}"`);
  } else if (text.startsWith('Can be undone: ')) {
    good = rules.includes(`"${text.replace(/^.*?: (yes|no|partly)\. /, '')}"`);
  } else if (/^- `/.test(line)) {
    good = /^`[0-9a-f]{16}` /.test(text) && example.includes(` ${text.slice(19)}. `);
  } else if (line.startsWith('**')) {
    good = said(text.replace(/^\*\*(.*): \d+\*\*$/, '$1'), /^kind\./);
  } else if (line.startsWith('#')) {
    good = said(text, /^(title|section\.\w+)$/);
  } else if (/^\d+\. /.test(line)) {
    // Its id is the start of the whole one, and that one belongs to the same finding.
    const [, id = '', sentence = ''] = text.match(/^`([0-9a-f]{6,16})` (.+)$/) ?? [];
    good = said(sentence, /^rule\.R-(?!UPD|HOUSE|BLIND)/) && seen.some(s => s.id.startsWith(id) && sentence.startsWith(`${s.title}. `));
  } else if (/^- /.test(line)) {
    good = said(text, /^rule\.R-(SECRET|UPD-01)/) || unseen(text);
  } else if (text.startsWith('Rated ')) {
    good = /^Rated (low|medium|high|critical)\b/.test(text) && said(text, /^why\.(?!rests)/);
  } else {
    good = text === how || said(text, /^(opening|all)\./);
  }
  if (!good) {
    wrong('example-note.md', `the program does not say: ${line}`);
  }
}

// The first look shows these words and no Markdown, and the answer below it is to a finding in it.
const look = need(lookFile);
const shown = look.match(/<div class="note">(.*?)<\/div>/s)?.[1] ?? '';
if (/[`#]|\*\*/.test(shown)) {
  wrong(lookFile, 'the example shows Markdown signs');
}
const answers = [...look.replace(shown, '').matchAll(/senn answer (\w+)/g)].map(([, id]) => id);
if (!answers.length || answers.some(id => !shown.includes(`<code>${id}</code>`))) {
  wrong(lookFile, `answers ${answers.join(', ') || 'nothing'}, and the example has no such finding`);
}

const signs: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };
const commandsIn = (html: string) => [...html.matchAll(/<pre class="command"><code>(.*?)<\/code><\/pre>/gs)].map(([, code = '']) => code.replace(/<[^>]*>/g, '').replace(/&\w+;/g, sign => signs[sign] ?? sign));

// The command under "Use it" for the page in the browser is the one in docs/page.md of the program, character by character.
const docsPage = readFileSync(join(program, 'docs/page.md'), 'utf8');
const viewThere = docsPage.match(/^```\n(.*?)\n```$/ms)?.[1] ?? '';
if (!viewThere.startsWith('ssh you@your-server ') || !viewThere.includes('senn view --html')) {
  wrong('docs/page.md of the program', 'has no command for your own account to make the page in its first code block');
}
const use = commandsIn(look.slice(look.indexOf('id="use"'), look.indexOf('id="next"')));
if (use.length !== 2) {
  wrong(lookFile, `has ${use.length} blocks of commands under "Use it", and it must have 2: the answer command and the command for the page`);
} else if (viewThere && use[1] !== viewThere) {
  wrong(lookFile, `block 2 of the commands under "Use it" is not the command in docs/page.md of the program:\n${use[1]}\nThere it says:\n${viewThere}`);
}

// The front page has the one line as soon as there is a release, and the script for its Copy button only then.
const onFront = commandsIn(front);
if (onFront.length !== (version ? 1 : 0)) {
  wrong('index.html', `has ${onFront.length} blocks of commands, and ${version ? 'with a release it must have 1: the one line' : 'without a release it must have none'}`);
}
if (front.includes('<script src="/copy.js"') !== (onFront.length > 0)) {
  wrong('index.html', 'loads copy.js without a command, or has a command without copy.js');
}

// With a release, the commands on /install/ are the ones of "Try it" in the program's README, character by character and in the same order.
// The README has the one line, the checkups, the AI paste, the steps "By hand" and the GitHub check. The one line stands on the front page too, and the AI paste block on /ai/, with our address filled in.
// And /install/ names the files that the program really releases, no other and none less.
if (version) {
  const installPage = at('/install/');
  const aiPage = at('/ai/');
  const here = commandsIn(need(installPage));
  const hereAi = commandsIn(need(aiPage));
  const tryIt = readFileSync(join(program, 'README.md'), 'utf8').match(/^## Try it\n(.*?)^## /ms)?.[1] ?? '';
  const there = [...tryIt.matchAll(/^```\n(.*?)\n```$/gms)].map(([, code = '']) => code);
  if (!/^### By hand$/m.test(tryIt)) {
    wrong('README.md of the program', 'has no section "By hand" under "Try it"');
  }
  if (!/^### Who built it$/m.test(tryIt)) {
    wrong('README.md of the program', 'has no section "Who built it" under "Try it"');
  }
  if (there.length !== 6) {
    wrong('README.md of the program', `has ${there.length} blocks of commands under "Try it", and it must have 6: the one line, the two checkup commands, the AI paste, the steps by hand, and the GitHub check`);
  }
  if (!there.includes('curl -fsSL https://getsenn.dev/install.sh | sh')) {
    wrong('README.md of the program', 'has no one-line install command under "Try it" yet: it still has only the old steps');
  }
  const thereInstall = there.length === 6 ? [there[0] ?? '', there[1] ?? '', there[2] ?? '', there[4] ?? '', there[5] ?? ''].map(code => code.replaceAll('https://getsenn.dev', settings.site)) : [];
  if (there.length === 6 && onFront[0] !== thereInstall[0]) {
    wrong('index.html', `the one line is not the one of "Try it" in the README of the program:\n${onFront[0] ?? '(nothing)'}\nThere it says:\n${thereInstall[0] ?? '(nothing)'}`);
  }
  if (here.length !== 5) {
    wrong(installPage, `has ${here.length} blocks of commands, and it must have 5: the one line, the two checkup commands, the steps by hand, and the GitHub check`);
  } else if (there.length === 6) {
    here.forEach((code, i) => {
      if (code !== thereInstall[i]) {
        wrong(installPage, `block ${i + 1} of the commands is not its block under "Try it" in the README of the program:\n${code}\nThere it says:\n${thereInstall[i] ?? '(nothing)'}`);
      }
    });
  }
  if (hereAi.length !== 1) {
    wrong(aiPage, `has ${hereAi.length} blocks of commands, and it must have 1: the AI paste block of "Try it" in the README of the program`);
  } else if (there.length === 6) {
    const thereAi = (there[3] ?? '').replaceAll('https://getsenn.dev', settings.site);
    if (hereAi[0] !== thereAi) {
      wrong(aiPage, `the block is not the AI paste block of "Try it" in the README of the program:\n${hereAi[0]}\nThere it says:\n${thereAi}`);
    }
  }
  const released = readFileSync(join(program, '.github/scripts/release.sh'), 'utf8').match(/^built=\((.+)\)$/m)?.[1]?.split(' ') ?? [];
  const named = new Set(need(installPage).match(/senn-linux-\w+/g));
  if (!released.length || [...named].sort().join(' ') !== released.sort().join(' ')) {
    wrong(installPage, `names the files ${[...named].join(', ')}, and the program releases ${released.join(', ') || 'none we could find in release.sh'}`);
  }
}

console.log(problems.length ? problems.join('\n') : `Good: ${pages.size} pages, ${sizes.map(s => `${s.size} bytes at most for a first visit to ${s.file}`).join(', ')}.`);
process.exitCode = problems.length ? 1 : 0;
