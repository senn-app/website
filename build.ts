// Builds the site into dist/. `node build.ts --made-up` builds the preview of a release instead, into made-up-preview/.
// The two never mix: which values go where is fixed here, and there is no option for the folder.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked, type Tokens } from 'marked';
import { appWords } from './app-words.ts';
import { frontWords } from './front-words.ts';
import help from './help.json' with { type: 'json' };
import pages from './pages.json' with { type: 'json' };
import { portalRule } from './portal.ts';
import realRelease from './release.json' with { type: 'json' };
import madeUpRelease from './release.made-up.json' with { type: 'json' };
import settings from './settings.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');

const madeUp = process.argv.includes('--made-up');
const release: typeof madeUpRelease = madeUp ? madeUpRelease : realRelease;
const out = join(here, madeUp ? 'made-up-preview' : 'dist');
/** The pages that lie beside docs/ in the program. */
const beside = ['AGENTS.md', 'PRIVACY.md'];
/** A checkout of the program, with docs/ and AGENTS.md in it. */
const program = resolve(here, process.env.SENN_PROGRAM || settings.program);
if (!existsSync(join(program, 'AGENTS.md'))) {
  throw new Error(`No AGENTS.md in ${program}. Put a checkout of ${settings.repository} there, or name another folder in SENN_PROGRAM or settings.json`);
}

const signs: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string) => text.replace(/[&<>"]/g, c => signs[c] ?? c);
const write = (file: string, text: string) => {
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), text);
};
/** What stands in the brackets of the pattern. When it is not in the text, the build stops. */
const pick = (text: string, pattern: RegExp, file: string) => {
  const value = text.match(pattern)?.[1];
  if (value === undefined) {
    throw new Error(`${file} has nothing like ${pattern}`);
  }
  return value;
};
/** In the code of a text, a flag such as --why stays in one piece at the end of a line. */
const whole = (code: string) => code.replace(/(?<=^|\s)--?[a-z][\w-]*/gi, '<span class="flag">$&</span>');
const command = (text: string) => `<pre class="command"><code>${escape(text)}</code></pre>`;

// ---- the frame around every page ----

const [, , logoAcross = NaN, logoDown = NaN] = pick(read('logo/logo.svg'), /viewBox="([^"]+)"/, 'logo/logo.svg').split(/[ ,]+/).map(Number);
const logoWidth = Math.round(40 * logoAcross / logoDown);
/** 1200 x 630. While the file is not there, no page names one. */
const hasShare = existsSync(join(here, 'logo/share.png'));

interface Frame {
  url: string;
  title: string;
  description: string;
  className: string;
  body: string;
  noIndex?: boolean;
  noScript?: boolean;
  /** The front page is wider, and the old address /#privacy still leads to a place on it. */
  front?: boolean;
}

function frame({ url, title, description, className, body, noIndex, noScript, front }: Frame) {
  const address = settings.site + url;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${madeUp || !url || noIndex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${address}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Senn">
<meta property="og:url" content="${address}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta name="twitter:card" content="${hasShare ? 'summary_large_image' : 'summary'}">${hasShare ? `
<meta property="og:image" content="${settings.site}/logo/share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The logo of Senn. Below it: A free checkup for your Linux server.">` : ''}`}
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/logo/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/logo/apple-touch-icon.png">
<link rel="preload" href="/fonts/atkinson-next.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
${noScript ? '' : '<script src="/copy.js" defer></script>\n'}</head>
<body${front ? ' class="wide"' : ''}>
<a class="skip" href="#text">Skip to the text</a>
${madeUp ? '<p class="made-up">Preview for us. The release on this page is made up. There is nothing to download at its addresses.</p>\n' : ''}<header class="top">
<a class="home" href="/"><img src="/logo/logo.svg" alt="Senn" width="${logoWidth}" height="40"></a>
<nav aria-label="Site"><a href="/docs/">Docs</a><a href="${settings.repository}">GitHub</a></nav>
</header>
<main id="text" class="${className}">
${body}
</main>
<footer class="bottom">
<a class="mail" href="mailto:hello@getsenn.dev">hello@getsenn.dev</a>
<a href="/app/">App</a>
<a href="/docs/">Docs</a>
<a${front ? ' id="privacy"' : ''} href="/privacy/">Privacy</a>
<a href="/legal/">Legal</a>
<a href="${link('AGENTS.md', 'SECURITY.md')}">Found a security problem?</a>
</footer>
</body>
</html>
`;
}

// ---- the words in words/ ----

/** The words of a page, with the values in place of their {{names}}. */
function words(file: string, values: Record<string, string | number> = {}) {
  return read(file).trim().replace(/\{\{([\w-]+)\}\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) {
      throw new Error(`${file} asks for {{${key}}}`);
    }
    return String(value);
  }).replace(/(?<=<code>).*?(?=<\/code>)/gs, whole);
}

/** The heading of a page in words/. */
const wordsHeading = (file: string) => pick(read(file), /<h1>(.+)<\/h1>/, file);
const withoutTags = (html: string) => html.replace(/<[^>]*>/g, '');
/** For a search engine, a short page is described by its own first sentence. */
const firstSentence = (body: string, file: string) => withoutTags(pick(body, /<p>(.+?\.)(?=\s|<\/p>)/s, file));

// ---- installing ----

/** What it runs on. The files of a release are built for older systems than the one you build yourself. */
function systems() {
  if (!release.version) {
    return "It's a single file for Linux x64. Alpine and very old systems probably won't run it. It can only read waiting updates on Ubuntu and Debian.";
  }
  return releaseSystems;
}

/** The one line of the program's README. */
const oneLine = `curl -fsSL ${settings.site}/install.sh | sh`;

/** The part of the front page about getting Senn. install() has the rest. */
function get() {
  const files = 'One file for Ubuntu and Debian.';
  const links = (text: string) => `<div class="go"><a class="b" href="/install/">${text}</a><a class="b2" href="/ai/">Use it with Claude Code, Codex or Cursor</a></div>`;
  return release.version
    ? `<p>${files}</p>\n${command(oneLine)}\n${links('More about installing')}`
    : `<p>${files} The first download is coming soon.</p>\n${links('Get Senn')}`;
}

function install() {
  if (!release.version) {
    return `<p>There's no download yet, but you can build it from source. You need git, gcc, libc6-dev and the <a href="https://dotnet.microsoft.com/en-us/download/dotnet/11.0">.NET 11 SDK</a>.</p>
${command(`git clone ${settings.repository}
cd senn
dotnet publish src/Checkup -c Release -r linux-x64 -o bin
install -D -m 755 bin/senn ~/.local/bin/senn`)}
<p>As root, use <code>/usr/local/bin/senn</code> in the last line instead. With your own account, sign out and in again if your server can't find <code>senn</code>.</p>`;
  }

  if (!/^\d+\.\d+\.\d+$/.test(release.version)) {
    throw new Error(`The version of the release is "${release.version}", and not three numbers such as 0.1.0`);
  }
  // The commands are the ones of the program's README, word for word. The check compares them.
  return `<p>First pick the account that will run it: root, or your own. Root sees more. Stay with that one, because each account keeps its own records. For root, sign in as root now, or type <code>sudo -i</code>.</p>
${command(oneLine)}
<p>It downloads the file for your server from our release on GitHub, compares it with the checksum there, and puts it in <code>/usr/local/bin/senn</code> for root, or in <code>~/.local/bin/senn</code> for your own account. It never calls <code>sudo</code>, and it doesn't start Senn. You can <a href="/install.sh">read it first</a>, or do it by hand, further down.</p>
<p>If it says that <code>curl</code> isn't found, install that first: <code>sudo apt update &amp;&amp; sudo apt install curl</code>. As root, leave out <code>sudo</code>.</p>
<p>At the end it says what to type next. With your own account that is:</p>
${command('~/.local/bin/senn checkup')}
<p>From the next time you sign in, <code>senn checkup</code> is enough. If it is not found, keep writing <code>~/.local/bin/senn</code>.</p>
<p>As root:</p>
${command('senn checkup')}
<p>To update, run the same line again with the same account. What Senn knows about your server stays.</p>
<p>To remove Senn, delete <code>~/.local/bin/senn</code>, or <code>/usr/local/bin/senn</code> if you installed it as root. Your answers and Senn's records are in <code>~/.local/state/senn</code>. If you made more for it, such as a timer, the program's README says how to take that out, under <a href="${settings.repository}/blob/${settings.branch}/README.md#update-or-remove-it">Update or remove it</a>.</p>
<details>
<summary>Do it by hand</summary>
<p>Pick the account as above, and run <code>uname -m</code>. If it says <code>x86_64</code>, take these lines as they are. If it says <code>aarch64</code>, change the first line to <code>FILE=senn-linux-arm64</code>. There's no file for other processors yet. As root, this puts Senn in <code>/usr/local/bin/senn</code>, and with your own account in <code>~/.local/bin/senn</code>.</p>
${command(`FILE=senn-linux-x64
FROM=${settings.repository}/releases/latest/download
TO=~/.local/bin/senn
[ "$(id -u)" = 0 ] && TO=/usr/local/bin/senn
cd "$(mktemp -d)"
curl -fsSLO "$FROM/$FILE"
curl -fsSLO "$FROM/SHA256SUMS"
grep "  $FILE\\$" SHA256SUMS | sha256sum --check &&
  install -D -m 755 "$FILE" "$TO"`)}
<p>It must say "OK". If it doesn't, nothing was installed. Start again from the first line.</p>
<p>If it says <code>cannot execute binary file: Exec format error</code>, your server needs the other file. Change the first line and start again.</p>
<p>To update by hand, do the same steps again with the same account. They leave the downloaded file in a folder in <code>/tmp</code>.</p>
</details>
<details>
<summary>Check that GitHub built it (optional)</summary>
<p>The checksum doesn't show who built the file. If you want to know that too, download the same file on your own computer as well. There you need GitHub's tool <code>gh</code>, signed in:</p>
${command(`gh attestation verify senn-linux-x64 --repo ${new URL(settings.repository).pathname.slice(1)}`)}
<p>Then compare <code>sha256sum senn-linux-x64</code> there with <code>sha256sum ~/.local/bin/senn</code> on the server, or as root with <code>sha256sum /usr/local/bin/senn</code>. Both must print the same sum. On ARM, the file is <code>senn-linux-arm64</code>.</p>
</details>`;
}

// ---- what the pages promise ----

const releaseSystems = "It's a single file for Linux, for x64 and 64-bit ARM. It runs on Ubuntu 20.04 or newer and Debian 11 or newer. It may run on other systems too, but there it probably can't tell which updates are waiting. It doesn't run on Alpine.";

/** Sentences of our pages by address, and the sentences they stand for, with the file of the program they are in. */
const promises: Record<string, Record<string, [file: string, sentence: string][]>> = {
  '/': {
    "Today Senn looks and tells you. It doesn't fix anything yet.": [['docs/what-it-never-does.md', 'This is Senn as it is today: it only looks.']],
    'About once a week, when you run it, it asks getsenn.dev for a newer version. You can turn that off.': [
      ['docs/what-it-never-does.md', 'Once a week it asks getsenn.dev whether a newer Senn is out. It sends its version and a number from 1 to 4, and you can turn that off.'],
      ['docs/plugins.md', '**Only during a visit,** and at most once a week.'],
    ],
  },
  '/install/': {
    [releaseSystems]: [
      ['docs/dependencies.md', 'Linux with glibc 2.29 or newer, on x64 or 64-bit ARM. That is Ubuntu from 20.04 on and Debian from 11 on.'],
      ['docs/dependencies.md', 'It does not run on Alpine, which has another C library.'],
      ['README.md', 'Waiting updates are read on Ubuntu and Debian.'],
    ],
  },
  '/docs/first-look/': {
    'This is true for the current version:': [['docs/what-it-never-does.md', 'This is Senn as it is today: it only looks.']],
    "Senn itself writes only its own files, and it doesn't restart, delete or pull anything. Some programs that it starts or asks write files of their own.": [
      ['docs/what-it-never-does.md', "Senn itself writes only its own files, and it restarts, deletes and pulls nothing. Some programs that it starts or asks write to files of their own, as they do whenever somebody uses them."],
    ],
    "It doesn't open files that look like secrets. The only exception is an access file for Kubernetes (kubeconfig), if you name one with --kubeconfig or in KUBECONFIG.": [
      ['docs/what-it-never-does.md', 'It does not open files that look like secrets, except for the kubeconfig that you name, with `--kubeconfig` or in `KUBECONFIG`.'],
    ],
    "It doesn't start by itself, and it installs nothing that does.": [['docs/what-it-never-does.md', 'It does not start itself. Nothing that repeats is installed, by `weekly` neither.']],
    "When you run it, it asks getsenn.dev at most once a week whether a newer Senn is out. It sends its version and a number from 1 to 4 that says roughly how long you've had it. The first note tells you before that happens, and senn plugin off hello turns it off. It sends nothing else to anybody outside, unless you turn something on.": [
      ['docs/what-it-never-does.md', 'Once a week it asks getsenn.dev whether a newer Senn is out. It sends its version and a number from 1 to 4, and you can turn that off. It sends nothing else to anybody outside, unless you turn something on.'],
      ['docs/plugins.md', '**Only during a visit,** and at most once a week.'],
      ['PRIVACY.md', 'The first note tells you about it, and nothing is sent before the week after.'],
      ['PRIVACY.md', '`senn plugin off hello`. It stays off with a newer Senn too.'],
      ['PRIVACY.md', '`age` is a number from 1 to 4 for how long it has been since Senn first told you about this here: up to 4 weeks, up to 12, up to 52, or longer.'],
    ],
    'You can also look at the last visit in your browser. Type this on your own computer, with your account and your server in it:': [
      ['docs/page.md', '`senn view --html` prints the last visit as a page for the browser on your computer: the questions that wait for you, the numbers, everything we found, and the map of what can reach what.'],
      ['docs/page.md', 'Type this on your own computer, with your account and your server in it.'],
    ],
    "Then open the file. It also shows a map of what can reach what. Keep it to yourself, because it tells what's open on your server. If root runs Senn, you need another line. Here's an example with made-up data.": [
      ['docs/page.md', 'It is one file. It opens with a double click, needs no network and sends nothing.'],
      ['docs/page.md', '`senn view --html` prints the last visit as a page for the browser on your computer: the questions that wait for you, the numbers, everything we found, and the map of what can reach what.'],
      ['docs/page.md', '**The file tells what is open on your server.**'],
      ['docs/page.md', 'So do not put it on a web server or into a chat, and delete it when you are done.'],
      ['docs/page.md', 'If root runs it, and you can sign in as root:'],
      ['docs/page.md', 'If root runs Senn and nobody can sign in as root, make the file on the server.'],
    ],
  },
};

/** A page promises nothing that the documentation does not promise. When a sentence changes on one side, somebody has to look at the pair. */
function hasPartners(url: string, line: string) {
  const partners = promises[url]?.[line];
  if (!partners) {
    throw new Error(`"${line}" on ${url} has no partner in the docs. The pairs are in build.ts, under "promises"`);
  }
  for (const [file, sentence] of partners) {
    if (!readFileSync(join(program, file), 'utf8').includes(sentence)) {
      throw new Error(`"${line}" on ${url} stands for "${sentence}", and ${file} does not say that any more`);
    }
  }
}

/** Every promise of this address is on the page, and has its partners. */
function keepsPromises(url: string, body: string) {
  const text = withoutTags(body);
  for (const line of Object.keys(promises[url] ?? {})) {
    if (!release.version && line === releaseSystems) {
      continue;
    }
    if (!text.includes(line)) {
      throw new Error(`${url} has no line "${line}"`);
    }
    hasPartners(url, line);
  }
}

// ---- the front page ----

/** The question about the database, with a name of its own for its buttons. */
const question = (name: string) => words('words/question.html', { ...frontWords, name });

function frontPage() {
  const body = words('words/front.html', {
    ...frontWords,
    get: get(),
    // The drawing and the card are for a wide screen, and the map with the same question in a door is for a phone. Only one of the two is ever displayed.
    'card-question': question('card'),
    'door-question': question('door'),
  });
  keepsPromises('/', body);
  write('index.html', frame({
    url: '/', className: 'front', body, front: true, noScript: !body.includes('<pre class="command">'),
    title: 'Senn: a free checkup for your Linux server',
    description: "Senn is a small, free program for your own Linux server or VPS. It tells you which system updates are waiting, which ports are open and what it couldn't check.",
  }));
}

// ---- the short pages ----

/** Pages with one heading and a few words: installing, the AI tool, and the privacy of this website. */
function shortPages() {
  const all: { url: string; file: string; values?: Record<string, string>; noScript?: boolean }[] = [
    { url: '/install/', file: 'words/install.html', values: { systems: systems(), install: install() } },
    { url: '/ai/', file: 'words/ai.html', values: { site: settings.site } },
    { url: '/privacy/', file: 'words/privacy.html', values: { 'app-privacy': escape(appWords.privacyLine) }, noScript: true },
  ];
  for (const { url, file, values, noScript } of all) {
    const name = wordsHeading(file);
    const body = words(file, values);
    keepsPromises(url, body);
    write(`${url}index.html`, frame({ url, title: name.includes('Senn') ? name : `${name} | Senn`, description: firstSentence(body, file), className: 'product app', body, noScript }));
  }
}

// ---- the app page ----

/** The three pages of the app: the form, and what the Worker leads to after it. */
function appPages() {
  const { title, intro, label, hint, button, small, privacy, thanks, again } = appWords;
  write('app/index.html', frame({
    url: '/app/',
    title: `${title} | Senn`,
    description: intro,
    className: 'product app',
    noScript: true,
    body: `<h1>${escape(title)}</h1>
<p>${escape(intro)}</p>
<form action="/app/send" method="post">
<label for="email">${escape(label)}</label>
<p class="hint" id="email-hint">${escape(hint)}</p>
<input id="email" name="email" type="email" required autocomplete="email" maxlength="254" aria-describedby="email-hint">
<div hidden aria-hidden="true">
<label for="website">Website</label>
<input id="website" name="website" type="text" autocomplete="off" tabindex="-1">
</div>
<button class="send" type="submit">${escape(button)}</button>
<p class="small">${escape(small)} <a href="/privacy/">${escape(privacy)}</a></p>
</form>`,
  }));
  write('app/thanks/index.html', frame({
    url: '/app/thanks/',
    title: `${thanks.title} | Senn`,
    description: thanks.text,
    className: 'product app',
    noIndex: true,
    noScript: true,
    body: `<h1>${escape(thanks.title)}</h1>
<p>${escape(thanks.text)}</p>`,
  }));
  write('app/again/index.html', frame({
    url: '/app/again/',
    title: `${again.title} | Senn`,
    description: `${again.before}${again.between}${again.address}${again.after}`,
    className: 'product app',
    noIndex: true,
    noScript: true,
    body: `<h1>${escape(again.title)}</h1>
<p><a href="/app/">${escape(again.before)}</a>${escape(again.between)}<a href="mailto:${escape(again.address)}">${escape(again.address)}</a>${escape(again.after)}</p>`,
  }));
}

// ---- the legal page ----

/** The licences and trademarks, in their own words file and the simple frame of the app page. */
function legalPage() {
  write('legal/index.html', frame({
    url: '/legal/',
    title: `${heading('legal.md', here)} | Senn`,
    description: 'The licences and trademarks of Senn and this website.',
    className: 'product app',
    noScript: true,
    body: markdown('legal.md', { help: true }),
  }));
}

// ---- the docs ----

/** The name GitHub gives a heading, so that links with # work in both places. */
const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');

function link(from: string, href: string) {
  if (/^(https?:|mailto:|#)/.test(href)) {
    return href;
  }
  const [path = '', anchor] = href.split('#');
  const file = posix.normalize(posix.join(posix.dirname(from), path));
  const page = pages.find(p => p.file === file);
  if (page) {
    return page.url + (anchor ? `#${anchor}` : '');
  }
  if (file.startsWith('..') || !existsSync(join(program, file))) {
    throw new Error(`${from} links to ${href}, and there is no such file`);
  }
  return `${settings.repository}/blob/${settings.branch}/${file}${anchor ? `#${anchor}` : ''}`;
}

/** A picture that a page of the docs shows. It comes along, at the same place beside the text. */
function picture(from: string, href: string) {
  const file = posix.normalize(posix.join(posix.dirname(from), href));
  if (!/^docs\/[\w/-]+\.png$/.test(file) || !existsSync(join(program, file))) {
    throw new Error(`${from} shows ${href}, and that is no PNG in docs/`);
  }
  const data = readFileSync(join(program, file));
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), data);
  return { address: `/${file}`, width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

/** The text of a page as it is, for agents. Only a link to a file that is not on the site goes to GitHub instead. */
function plain(file: string) {
  return readFileSync(join(program, file), 'utf8').replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (whole: string, shown: string, text: string, href: string) => {
    if (shown) {
      return whole;
    }
    const address = link(file, href);
    return address.startsWith(settings.repository) ? `[${text}](${address})` : whole;
  });
}

function helpLink(from: string, href: string) {
  if (/^(https?:|mailto:|#|\/)/.test(href)) {
    return href;
  }
  throw new Error(`${from} links to ${href}, which is not a web address or a path on this site`);
}

function markdown(file: string, options: { help?: boolean } = {}) {
  const fromHelp = options.help ?? false;
  const base = fromHelp ? here : program;
  const used = new Map<string, number>();
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        const name = slug(text.replace(/`/g, ''));
        const count = used.get(name) ?? 0;
        used.set(name, count + 1);
        return `<h${depth} id="${name}${count ? `-${count}` : ''}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        return `<a href="${escape(fromHelp ? helpLink(file, href) : link(file, href))}">${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) {
        if (fromHelp) {
          throw new Error(`${file} shows ${href}, and help pages have no pictures`);
        }
        const { address, width, height } = picture(file, href);
        return `<span class="scroll" tabindex="0"><img src="${address}" width="${width}" height="${height}" alt="${escape(text)}"></span>`;
      },
      codespan({ text }) {
        return `<code>${whole(escape(text))}</code>`;
      },
      code({ text }) {
        return fromHelp
          ? `<pre class="command"><code tabindex="0">${escape(text)}</code></pre>\n`
          : `<pre tabindex="0"><code>${escape(text)}</code></pre>\n`;
      },
      table(token) {
        const row = (cells: Tokens.TableCell[], tag: 'th' | 'td') => `<tr>${cells.map(c => `<${tag}${tag === 'th' ? ' scope="col"' : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`;
        const numbered = token.rows.every(r => /^\d+$/.test(r[0]?.text ?? ''));
        return `<div class="scroll" tabindex="0">\n<table${numbered ? ' class="numbered"' : ''}>\n<thead>${row(token.header, 'th')}</thead>\n<tbody>\n${token.rows.map(r => row(r, 'td')).join('\n')}\n</tbody>\n</table>\n</div>\n`;
      },
      html({ text }) {
        throw new Error(`${file} has HTML in it: ${text}`);
      },
    },
  });
  return marked.parse(readFileSync(join(base, file), 'utf8'), { async: false }).trim();
}

const heading = (file: string, base = program) => pick(readFileSync(join(base, file), 'utf8'), /^# (.+)$/m, file);
const languageName = new Intl.DisplayNames(['en'], { type: 'language' });

function helpLabel(page: typeof help[number]) {
  const text = escape(heading(page.file, here));
  if (!page.lang || page.lang === 'en') {
    return text;
  }
  const name = languageName.of(page.lang);
  if (!name) {
    throw new Error(`${page.file} has an unknown language "${page.lang}"`);
  }
  return `<span lang="${escape(page.lang)}">${text}</span> (${escape(name)})`;
}

/** The name of a page in the lists of the docs: its own heading. */
const docsLabel = (page: { file: string }) => escape(page === firstLook ? wordsHeading(page.file) : heading(page.file));

function sidebar(currentUrl: string) {
  const docsList = [firstLook, ...pages].map(p => `<li><a href="${p.url}"${p.url === currentUrl ? ' aria-current="page"' : ''}>${docsLabel(p)}</a></li>`).join('\n');
  const helpList = help.map(p => `<li><a href="${p.url}"${p.url === currentUrl ? ' aria-current="page"' : ''}>${helpLabel(p)}</a></li>`).join('\n');
  return `<nav class="pages" aria-label="Docs">
<details>
<summary>All pages</summary>
<ul>
${docsList}
</ul>
<p class="group">Help</p>
<ul>
${helpList}
</ul>
</details>
</nav>`;
}

const git = (...args: string[]) => execFileSync('git', ['-C', program, ...args], { encoding: 'utf8' }).trim();

function docs() {
  // A new page in docs/, or one of those beside it, must be put in its place, or left out on purpose.
  const found = [...beside.filter(f => existsSync(join(program, f))), ...readdirSync(join(program, 'docs'), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.md')).map(f => `docs/${f.replaceAll('\\', '/')}`)];
  const known = [...pages.map(p => p.file), ...settings.leaveOut];
  const markers: string[] = [];
  for (const file of found) {
    readFileSync(join(program, file), 'utf8').split('\n').forEach((text, index) => {
      if (text.includes('TO CHECK')) {
        markers.push(`${file}:${index + 1}: ${text.trim()}`);
      }
    });
  }
  if (markers.length) {
    throw new Error(`The docs contain "TO CHECK":\n${markers.join('\n')}`);
  }
  const lost = [...found.filter(f => !known.includes(f)), ...known.filter(f => !found.includes(f))];
  if (lost.length) {
    throw new Error(`pages.json, "leaveOut" in settings.json and the pages of the program do not agree about: ${lost.join(', ')}`);
  }

  // The last commit that changed the docs. Work on the site alone does not move it.
  const sources = ['--', 'docs', ...beside];
  const commit = git('log', '-1', '--format=%H', ...sources);
  const changed = git('status', '--porcelain', ...sources) !== '';
  if (changed) {
    console.warn('The docs have changes that are not committed.');
  }
  const built = `<p class="built">Built from commit <a href="${settings.repository}/commit/${commit}">${commit.slice(0, 7)}</a>${changed ? ', with changes that are not committed' : ''}.</p>`;

  for (const page of pages) {
    const body = `${sidebar(page.url)}
<article class="article">
${markdown(page.file)}
${built}
</article>`;
    write(`${page.url}index.html`, frame({ ...page, title: `${page.title ?? heading(page.file)} | Senn`, className: 'docs', body }));
    // AGENTS.md links to docs/second-opinion.md, and that works from /agents.md too.
    write(page.file === 'AGENTS.md' ? 'agents.md' : page.file, plain(page.file));
  }
}

/** Help pages that belong to this website, not to the program. */
function helpPages() {
  const found = readdirSync(join(here, 'help'), { recursive: true, encoding: 'utf8' })
    .filter(f => statSync(join(here, 'help', f)).isFile())
    .map(f => `help/${f.replaceAll('\\', '/')}`);
  const known = help.map(p => p.file);
  const lost = [...found.filter(f => !known.includes(f)), ...known.filter(f => !found.includes(f))];
  if (lost.length) {
    throw new Error(`help.json and help/ do not agree about: ${lost.join(', ')}`);
  }

  for (const page of help) {
    const lang = page.lang ? ` lang="${escape(page.lang)}"` : '';
    const body = `${sidebar(page.url)}
<article class="article"${lang}>
${markdown(page.file, { help: true })}
</article>`;
    write(`${page.url}index.html`, frame({ ...page, title: `${page.title ?? heading(page.file, here)} | Senn`, className: 'docs', body }));
  }
}

// ---- the first look ----

/** It stands in the docs, before the pages from the program, and its words are in words/ and example-note.md. */
const firstLook = {
  url: '/docs/first-look/',
  file: 'words/first-look.html',
  description: 'The film, an example of a note, how to use it, and what comes next.',
};

/** The words of the note, set as text: the signs of its Markdown become headings, paragraphs and code. */
function note() {
  const lines = read('example-note.md').split('\n').filter(line => line.trim()).map(line => {
    const text = escape(line.replace(/^(#+|\d+\.|-)? */, '')).replace(/`([^`]+)`/g, '<code>$1</code>');
    const kind = line.startsWith('#') ? 'title' : /^\d+\. /.test(line) ? 'finding' : '';
    return `<p${kind && ` class="${kind}"`}>${text}</p>`;
  });
  return `<div class="note">\n${lines.join('\n')}\n</div>`;
}

function firstLookPage() {
  const values: Record<string, string | number> = { note: note() };
  for (const [name, file] of [['wide', 'looks-after-wide'], ['tall', 'looks-after-tall'], ['dimmer-wide', 'dimmer-wide'], ['dimmer-tall', 'dimmer-tall']] as const) {
    const svg = read(`pictures/${file}.svg`);
    for (const side of ['width', 'height']) {
      values[`${name}-${side}`] = Math.round(parseFloat(pick(svg, new RegExp(` ${side}="([\\d.]+)`), `pictures/${file}.svg`)));
    }
  }
  const { url, file, description } = firstLook;
  const body = words(file, values);
  keepsPromises(url, body);
  for (const [, inner = ''] of body.slice(body.indexOf('id="never"')).matchAll(/<(?:li|p)>(.*?)<\/(?:li|p)>/gs)) {
    // The link to the full list promises nothing.
    if (!/^<a [^>]*>[^<]*<\/a>$/.test(inner)) {
      hasPartners(url, inner.replace(/<\/?(?:code|span)\b[^>]*>/g, ''));
    }
  }
  write(`${url}index.html`, frame({
    url, title: `${wordsHeading(file)} | Senn`, description, className: 'docs',
    body: `${sidebar(url)}
<article class="article look">
${body}
</article>`,
  }));
}

/** The first page of the docs: every page with the short name it has in the list at the side, and its description. Those for a start come first. */
function docsIndex() {
  const list = (some: { url: string; file: string; description: string }[]) => `<ul>
${some.map(p => `<li><a href="${p.url}">${docsLabel(p)}</a><p>${escape(p.description)}</p></li>`).join('\n')}
</ul>`;
  const helpList = `<ul>
${help.map(p => `<li><a href="${p.url}">${helpLabel(p)}</a><p${p.lang ? ` lang="${escape(p.lang)}"` : ''}>${escape(p.description)}</p></li>`).join('\n')}
</ul>`;
  write('docs/index.html', frame({
    url: '/docs/', title: 'Docs | Senn', description: 'All pages of the docs of Senn, and what is in each.', className: 'index',
    body: `<h1>Docs</h1>
${list([firstLook, ...pages.filter(p => !p.more)])}
<h2>More</h2>
${list(pages.filter(p => p.more))}
<h2>Help</h2>
${helpList}`,
  }));
}

// ---- everything ----

rmSync(out, { recursive: true, force: true });
frontPage();
shortPages();
appPages();
legalPage();
firstLookPage();
docs();
helpPages();
docsIndex();
write('404.html', frame({ url: '', title: 'Not found | Senn', description: 'There is no page at this address.', className: 'product', body: '<h1>There is no page here.</h1>\n<p><a href="/docs/">All docs</a></p>' }));
// install.sh goes online as it stands here, byte for byte.
for (const file of ['style.css', 'pictures', 'logo', 'film', 'install.sh']) {
  cpSync(join(here, file), join(out, file), { recursive: true });
}
// A browser reads no TypeScript. Node takes the types out, as it does with this file.
write('copy.js', stripTypeScriptTypes(read('copy.ts')));
// The example of the portal, as it came. Its rule stands in it, and its hashes change with every new one, so nobody copies it by hand.
const { rule, problems } = portalRule(read('portal/index.html'));
if (problems.length) {
  throw new Error(problems.map(problem => `portal/index.html: ${problem}`).join('\n'));
}
mkdirSync(join(out, 'portal'));
cpSync(join(here, 'portal/index.html'), join(out, 'portal/index.html'));
cpSync(join(here, 'logo/favicon.ico'), join(out, 'favicon.ico'));
const fonts = join(here, 'node_modules/@fontsource-variable');
mkdirSync(join(out, 'fonts'));
for (const kind of ['next', 'mono']) {
  cpSync(join(fonts, `atkinson-hyperlegible-${kind}/files/atkinson-hyperlegible-${kind}-latin-wght-normal.woff2`), join(out, `fonts/atkinson-${kind}.woff2`));
}
const fontLicense = (kind: string) => readFileSync(join(fonts, `atkinson-hyperlegible-${kind}/LICENSE`), 'utf8');
const afterCopyright = (text: string) => text.slice(text.indexOf('\n') + 1);
const copyrightLine = (text: string) => text.split('\n', 1)[0] ?? '';
const nextLicense = fontLicense('next');
const monoLicense = fontLicense('mono');
if (afterCopyright(nextLicense) === afterCopyright(monoLicense)) {
  write('fonts/LICENSE.txt', `${copyrightLine(nextLicense)}\n${copyrightLine(monoLicense)}\n${afterCopyright(nextLicense)}`);
} else {
  write('fonts/LICENSE.txt', `${nextLicense}${nextLicense.endsWith('\n') ? '' : '\n'}${monoLicense}`);
}
if (madeUp) {
  write('robots.txt', 'User-agent: *\nDisallow: /\n');
} else {
  write('_headers', read('headers.txt').replace('{{portal-rule}}', () => rule));
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${settings.site}/sitemap.xml\n`);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/install/', '/ai/', '/app/', '/privacy/', '/legal/', '/docs/', firstLook.url, ...pages.map(p => p.url), ...help.map(p => p.url)].map(url => `<url><loc>${settings.site}${url}</loc></url>`).join('\n')}\n</urlset>\n`);
}
console.log(`Built ${out}`);
