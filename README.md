# getsenn.dev

The website of [Senn](https://github.com/senn-app/senn): one product page and the docs. Plain files, no framework, nothing loaded from another host.

## Build it

It needs Node 22 or newer, and the program for the docs. The first line gets it into the folder `program`:

```
git submodule update --init
npm ci --ignore-scripts
npm run build
npm run check
```

Then look at it on http://127.0.0.1:8000:

```
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

`dist/` is the whole site. Nothing else goes online.

## Where the docs come from

From `docs/` and `AGENTS.md` in the checkout of the program. They are never copied into this repository. The folder `program` is a git submodule: this repository only notes which commit of the program it uses. Each page says at its end the last commit that changed the docs.

To take the newest docs, and look at them before they go online:

```
git submodule update --remote program
npm run build
npm run check
```

Then commit `program`. To try docs from another folder, name it in the variable `SENN_PROGRAM`.

`pages.json` holds the order, the address, the title and the description of each page. A new file in `docs/` stops the build until it is in there, or under `leaveOut` in `settings.json`. A picture that a page shows comes along by itself, as PNG.

## Change something

| What | Where |
|---|---|
| The text of the product page | `product.html` |
| The example note | `example-note.md`. The check compares each line, to its end, with the sentences of the program |
| The first download | `release.json`. While `version` is empty, the page says that there is none |
| The logo and the icons | `logo/` |
| The picture for chats | `sketches/share.mjs`. It makes `logo/share.png`, 1200 x 630, from the logo and the heading |
| The sketches | `sketches/*.excalidraw`, on [excalidraw.com](https://excalidraw.com). Each has a tall one for phones |

After a change to a sketch or to `logo/favicon.svg`, make the pictures and icons again:

```
cd sketches
npm ci --ignore-scripts
npm run draw
```

After a change to `logo/logo.svg` or to the heading of the product page, make the picture for chats again, with `npm run share` as the last line. The heading stands in `sketches/share.mjs` a second time.

`npm run preview` shows the install block with a made-up release. It goes to `made-up-preview/`, says so on every page, and asks search engines to stay away. Never put it online.

## Put it online

Any host for plain files will do. `404.html` is the page for an address that is not there. `dist/_headers` holds the headers to send, in the form that Cloudflare Pages and Netlify read. For another server, copy them from [`headers.txt`](headers.txt). Two of them are easy to forget: the `Content-Security-Policy`, and `text/plain` for `/agents.md` and `/docs/*.md`, because some servers offer these as a download.

## Licence

Apache-2.0, see [LICENSE](LICENSE). The typeface is Atkinson Hyperlegible Next and Mono, under the SIL Open Font License. The letters in the sketches are Excalifont, under the same licence.
