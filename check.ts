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

// The preview has no headers. It never goes online.
if (!pages.get('index.html')?.includes('<p class="made-up">')) {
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
  if (!sitemap.includes(`<loc>${settings.site}/legal/</loc>`)) {
    wrong('sitemap.xml', 'does not name /legal/');
  }
  for (const entry of help) {
    if (!sitemap.includes(`<loc>${settings.site}${entry.url}</loc>`)) {
      wrong('sitemap.xml', `does not name ${entry.url}`);
    }
  }
}

const front = pages.get('index.html');
if (front === undefined) {
  throw new Error(`No index.html in ${root}`);
}
if (/[—!]/.test(front.replace(/<!DOCTYPE/, '')) || /\p{Extended_Pictographic}/u.test(front)) {
  wrong('index.html', 'has an em dash, an exclamation mark or an emoji');
}
if (!front.includes(`for up to 31 days. ${appWords.privacyLine}`)) {
  wrong('index.html', 'does not say in the privacy line what happens to an email from getsenn.dev/app');
}

// The three pages of the app: the form works without JavaScript, and the two pages after it stay out of search.
const app = pages.get('app/index.html');
if (app === undefined) {
  wrong('app/index.html', 'is not there');
} else {
  for (const part of ['action="/app/send"', 'method="post"', 'type="email"', 'required', 'autocomplete="email"', 'maxlength="254"', 'aria-describedby="email-hint"', 'id="email-hint"', 'for="email"', 'id="email"', 'name="website"', 'autocomplete="off"', 'name="email"', 'type="submit"', 'href="/#privacy"']) {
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

// The legal page is there, and it names the Python logo while the film is on the site.
const legal = pages.get('legal/index.html');
if (legal === undefined) {
  wrong('legal/index.html', 'is not there');
} else if (front.includes('/film/') && !legal.includes('The Python logo in the film is a trademark of the Python Software Foundation.')) {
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

// Every page has the same footer, with the app link, the legal link and the address above the security line.
for (const [file, html] of pages) {
  if (file === portalFile) {
    continue;
  }
  if (!html.includes('<a href="/docs/">Docs</a> <a href="/app/">App</a> <a href="/#privacy">Privacy</a> <a href="/legal/">Legal</a>')) {
    wrong(file, 'does not have App between Docs and Privacy and Legal after Privacy in the footer');
  }
  if (!html.includes('Write to me: <a href="mailto:hello@getsenn.dev">hello@getsenn.dev</a>')) {
    wrong(file, 'has no "Write to me" line in the footer');
  }
  if (html.indexOf('Write to me:') > html.indexOf('Found a security problem?')) {
    wrong(file, 'puts the "Write to me" line below the security line');
  }
}

// All a first visit can load, not packed, with both sizes of each sketch. A film with preload="none" waits for a click, so only its poster counts.
const lazy = new Set([...front.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/g)]
  .filter(([, attributes = '']) => /\bpreload="none"/.test(attributes))
  .flatMap(([, attributes = '', inner = '']) => [...`${attributes} ${inner}`.matchAll(/\s(?:src|href)="(\/[^"#]+\.\w+)"/g)].map(([, url = '']) => at(url))));
const first = ['index.html', 'favicon.ico', ...new Set([...front.matchAll(/\s(?:src|srcset|href|poster)="(\/[^"#]+\.\w+)"/g)].map(([, url = '']) => at(url)))].filter(f => !lazy.has(f)).concat('fonts/atkinson-mono.woff2');
const size = [...new Set(first)].reduce((sum, f) => sum + (existsSync(join(root, f)) ? statSync(join(root, f)).size : 0), 0);
if (size > 300_000) {
  wrong('index.html', `a first visit loads ${size} bytes`);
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

// The page shows these words and no Markdown, and the answer below it is to a finding in it.
const shown = front.match(/<div class="note">(.*?)<\/div>/s)?.[1] ?? '';
if (/[`#]|\*\*/.test(shown)) {
  wrong('index.html', 'the example shows Markdown signs');
}
const answers = [...front.replace(shown, '').matchAll(/senn answer (\w+)/g)].map(([, id]) => id);
if (!answers.length || answers.some(id => !shown.includes(`<code>${id}</code>`))) {
  wrong('index.html', `answers ${answers.join(', ') || 'nothing'}, and the example has no such finding`);
}

const signs: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };
const commandsIn = (html: string) => [...html.matchAll(/<pre class="command"><code>(.*?)<\/code><\/pre>/gs)].map(([, code = '']) => code.replace(/<[^>]*>/g, '').replace(/&\w+;/g, sign => signs[sign] ?? sign));

// The command under "Use it" for the page in the browser is the one in docs/page.md of the program, character by character.
const docsPage = readFileSync(join(program, 'docs/page.md'), 'utf8');
const viewThere = docsPage.match(/^```\n(.*?)\n```$/ms)?.[1] ?? '';
if (!viewThere.startsWith('ssh you@your-server ') || !viewThere.includes('senn view --html')) {
  wrong('docs/page.md of the program', 'has no command for your own account to make the page in its first code block');
}
const use = commandsIn(front.slice(front.indexOf('id="use"'), front.indexOf('id="ai"')));
if (use.length !== 2) {
  wrong('index.html', `has ${use.length} blocks of commands under "Use it", and it must have 2: the answer command and the command for the page`);
} else if (viewThere && use[1] !== viewThere) {
  wrong('index.html', `block 2 of the commands under "Use it" is not the command in docs/page.md of the program:\n${use[1]}\nThere it says:\n${viewThere}`);
}

// With a release, the commands under "Install" are the ones of "Try it" in the program's README, character by character and in the same order.
// The README has the one line, the checkups, the AI paste, the steps "By hand" and the GitHub check. The AI paste block stands under "Use it with your AI tool" on our page, with our address filled in.
// And the page names the files that the program really releases, no other and none less.
if (front.includes('/releases/latest/download')) {
  const here = commandsIn(front.slice(front.indexOf('id="install"'), front.indexOf('id="use"')));
  const hereAi = commandsIn(front.slice(front.indexOf('id="ai"'), front.indexOf('id="next"')));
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
  if (here.length !== 5) {
    wrong('index.html', `has ${here.length} blocks of commands under "Install", and it must have 5: the one line, the two checkup commands, the steps by hand, and the GitHub check`);
  } else if (there.length === 6) {
    here.forEach((code, i) => {
      if (code !== thereInstall[i]) {
        wrong('index.html', `block ${i + 1} of the commands under "Install" is not its block under "Try it" in the README of the program:\n${code}\nThere it says:\n${thereInstall[i] ?? '(nothing)'}`);
      }
    });
  }
  if (hereAi.length !== 1) {
    wrong('index.html', `has ${hereAi.length} blocks of commands under "Use it with your AI tool", and it must have 1: the AI paste block of "Try it" in the README of the program`);
  } else if (there.length === 6) {
    const thereAi = (there[3] ?? '').replaceAll('https://getsenn.dev', settings.site);
    if (hereAi[0] !== thereAi) {
      wrong('index.html', `the block under "Use it with your AI tool" is not the AI paste block of "Try it" in the README of the program:\n${hereAi[0]}\nThere it says:\n${thereAi}`);
    }
  }
  const released = readFileSync(join(program, '.github/scripts/release.sh'), 'utf8').match(/^built=\((.+)\)$/m)?.[1]?.split(' ') ?? [];
  const named = new Set(front.match(/senn-linux-\w+/g));
  if (!released.length || [...named].sort().join(' ') !== released.sort().join(' ')) {
    wrong('index.html', `names the files ${[...named].join(', ')}, and the program releases ${released.join(', ') || 'none we could find in release.sh'}`);
  }
}

console.log(problems.length ? problems.join('\n') : `Good: ${pages.size} pages, ${size} bytes at most for a first visit.`);
process.exitCode = problems.length ? 1 : 0;
