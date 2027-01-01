# getsenn.dev

The website of [Senn](https://github.com/senn-app/senn): the front page, a few short pages, the docs, and [an example of the portal](#the-example-of-the-portal). Plain files, nothing loaded from another host.

The licences and trademarks are at <https://getsenn.dev/legal/>, with the words in [`legal.md`](legal.md).

## Build it

It needs Node 24 or newer, and the program for the docs. The first line gets it into the folder `program`:

```
git submodule update --init
npm ci --ignore-scripts
npm run types
npm run build
npm run check
```

Then look at it on http://127.0.0.1:8000:

```
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

`dist/` is the whole site. Nothing else goes online.

## Where the docs come from

The docs come from `docs/`, `AGENTS.md` and `PRIVACY.md` in the `program` submodule, which points to a commit of [senn-app/senn](https://github.com/senn-app/senn). They are never copied into this repository. Changes to a docs page belong in [senn-app/senn](https://github.com/senn-app/senn), not here. [`pages.json`](pages.json) sets the order, address, title and description of each docs page.

## Help pages

Help pages are Markdown files in `help/` starting with a `#` heading, listed in `help.json` with `file`, `url`, `title`, `description` and `lang` when not English. They appear under "Help" on `/docs/` and in the side list, with the language name beside them. Site links start with `/`. Run `npm run build` and `npm run check` after editing.

## Change the front page

The text of the front page is in [`words/front.html`](words/front.html). It has the doors twice, as a drawing for a wide screen and as a map for a phone. The words that stand in both are in [`front-words.ts`](front-words.ts), and the question is in [`words/question.html`](words/question.html). When [`release.json`](release.json) names a version, the page shows the one line that installs Senn. The other pages with words of their own:

- `/install/`: [`words/install.html`](words/install.html). The commands come from [`build.ts`](build.ts) and must match `README.md` in `senn-app/senn`.
- `/ai/`: [`words/ai.html`](words/ai.html).
- `/privacy/`: [`words/privacy.html`](words/privacy.html), about this website.
- `/legal/`: [`legal.md`](legal.md).
- `/docs/first-look/`: [`words/first-look.html`](words/first-look.html), with the film, the sketches and the example note. The note is in [`example-note.md`](example-note.md), and `npm run check` compares each line of it with the program.

Some sentences on these pages stand for sentences in the docs of the program. The pairs are in `build.ts`, under "promises", and the build stops when one side changes. To send a change, run the build and check commands above and open a pull request.

The sketches are in [`sketches/`](sketches), drawn on [excalidraw.com](https://excalidraw.com). After a change to one, or to `logo/favicon.svg`, make the pictures again:

```
cd sketches
npm ci --ignore-scripts
npm run draw
```

After a change to `logo/logo.svg`, run `npm run share` there. The words on the picture for chats stand in `sketches/share.ts`.

## The example of the portal

[`portal/index.html`](portal/index.html) is built from `portal/` in `senn-app/senn` and goes online as <https://getsenn.dev/portal/>, byte for byte. Nobody edits it here, and `npm run check` compares it with the SHA-256 in [`portal/from.json`](portal/from.json). Its own Content-Security-Policy header is copied from the file into `dist/_headers` and checked against [`portal.ts`](portal.ts) so only its own scripts and style may run.

## The app page

<https://getsenn.dev/app/> has one field for an email, for people who want to try the app for Senn. The words of its three pages and the privacy line are in [`app-words.ts`](app-words.ts). No JavaScript is needed. The form posts to `getsenn.dev/app/send`, where the Worker in [`cloudflare/app/`](cloudflare/app) sends the address to us as a mail and answers 303 to `/app/thanks/`, or to `/app/again/` when something does not work. It stores no address and our code logs none: only the date and the number of mails of the day, up to 100 a UTC day, and the rate limit of 3 calls a minute for one IP address where Cloudflare has the binding, with the IP address used only to build the key in memory. Somebody with many addresses can use up the 100 mails of a day, and people then read the address hello@getsenn.dev on the page.

Three things are set once in the Cloudflare dashboard for the Worker `getsenn-app`:

1. **The sending domain.** Under Compute, Email Service, Email Sending, Onboard Domain, set up `getsenn.dev`. It adds the records under `cf-bounce.getsenn.dev` and a `_dmarc` record with `p=reject` when there is none.
2. **The secret `MAIL_TO`.** Add it in the settings of the Worker. It is the address the mail goes to, the private address of the owner, and it stands in no file of this repository. On the free plan Cloudflare sends only to destination addresses verified in the account.
3. **The route.** Add once the route `getsenn.dev/app/send` to the Worker `getsenn-app`, so that the upload token needs no rights on the domain.

To try the Worker in this repository, with Miniflare and a stand-in for the mail and the limiter:

```
cd cloudflare
npm ci --ignore-scripts
npm run types
npm run test-app
npm run rehearse-app
```

`npm run try-app` runs it locally with `wrangler dev --config app/wrangler.jsonc`. On your own computer, give it a made-up address like this:

```
npm run try-app -- --var MAIL_TO:inbox@example.test
```

Wrangler then only writes the mail to a file under `cloudflare/app/.wrangler/tmp/email/`; no mail leaves your computer.

## The install script

[`install.sh`](install.sh) goes online as <https://getsenn.dev/install.sh>, byte for byte and as plain text, so people can read it before running `curl -fsSL https://getsenn.dev/install.sh | sh`. What it promises stands at its top. To test it locally with Docker and OpenSSL, run:

```
npm run test-install
```

## The hello

Once a week Senn asks `https://getsenn.dev/hello?v=0.3.0&age=2` (its version and an age from 1 to 4) for the newest version and whether a newer release fixes a security bug. The Worker in [`cloudflare/hello/`](cloudflare/hello) counts weekly check-ins by week, version and age, and publishes finished weeks at <https://getsenn.dev/hello/weeks.json>. The Worker keeps no IP address, user agent, country or time, and its logs are off, though Cloudflare still logs requests to `getsenn.dev`.

To test it, run:

```
cd cloudflare
npm ci --ignore-scripts
npm run types
npm run test-hello
```

## How it gets online

The site is a Cloudflare Worker with static assets configured in [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc), with headers from [`headers.txt`](headers.txt). A change on `main` runs [`online.yml`](.github/workflows/online.yml), which builds the site, runs `npm run check` and the install script tests, uploads `dist/` to Cloudflare and compares the live pages with the build. The hello Worker deploys separately through [`hello.yml`](.github/workflows/hello.yml), and the app Worker through [`app.yml`](.github/workflows/app.yml).

## Licence

Apache-2.0, see [LICENSE](LICENSE). The typeface is Atkinson Hyperlegible Next and Mono, under the SIL Open Font License. The letters in the sketches are Excalifont, and the word "Senn" in the logo is drawn from Bricolage Grotesque Bold, both under the same licence. The example of the portal has the two typefaces and Svelte (MIT) in it, and their licences stand at the end of the file.
