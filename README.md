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

## How it gets online

A change on `main` starts the workflow [`online.yml`](.github/workflows/online.yml). It builds the site and runs `npm run check`. Only when that is good, it uploads the same files to Cloudflare. Then it compares every address with what was built.

The site is a Cloudflare Worker with static assets: files only, no code of ours. [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc) is its setup. `dist/_headers` holds our headers, and it comes from [`headers.txt`](headers.txt).

To try it here, without an account:

```
cd cloudflare
npm ci --ignore-scripts
npm run try
```

Then, in a second terminal: `node check-online.mjs http://127.0.0.1:8787`.

### Once, before the first time

Until step 8 nothing is uploaded. Only step 7 creates a secret.

1. **Both repositories are public**, senn-app/senn and this one, and this work is on `main`. The free GitHub plan has environments with secrets for public repositories only. The workflow cannot read senn-app/senn before that, and fails.
2. **The Worker.** In the Cloudflare dashboard: **Workers & Pages** > **Create application** > the **Hello World** template. Name it `getsenn-dev`, exactly so, and select **Deploy**. A token for one Worker needs a Worker that exists.
3. **The switches**, in the domain getsenn.dev. See [the list below](#switches).
4. **www.** In the domain:
   - **DNS** > **Records**: add an `A` record, name `www`, address `192.0.2.0`, **Proxied**. The address is a placeholder.
   - **Rules** > **Overview** > **Create rule** > **Redirect Rule**, with **Wildcard pattern**. **Request URL**: `http*://www.getsenn.dev/*`. **Target URL**: `https://getsenn.dev/${2}`. **Status code**: `301`. **Preserve query string**: on. Then **Deploy**.
5. **The domain.** **Workers & Pages** > `getsenn-dev` > **Settings** > **Domains & Routes** > **Add** > **Custom Domain**: `getsenn.dev`, then **Add Custom Domain**. If the domain has a `CNAME` record for `getsenn.dev` itself, delete that first. Until step 9 the address says "Hello World".
6. **The place for the secret.** On GitHub, in this repository: **Settings** > **Environments** > **New environment**, name `cloudflare`. Under **Deployment branches** choose **Selected branches and tags** and add `main`. Then select **Add environment secret**, type the name `CLOUDFLARE_API_TOKEN`, and leave this tab open.
7. **The secret.** In a second tab, in Cloudflare: **Manage account** > **Settings** > **Access management** > **Account API tokens** > **Create token** > **Start from scratch**.
   - Scope: **Specified Workers**, and there only `getsenn-dev`. Permission: **Individual Workers**, **Editor**. Nothing else.
   - **Token expiration**: **1 year**. When it is over, uploads fail and the site stays as it is.
   - **Review token** > **Create token**. Cloudflare shows it once. Copy it straight into the tab from step 6 and save it there. It goes into no chat, no file and no mail.
8. **The switch for the upload.** In Cloudflare, copy the **Account ID** from **Workers & Pages** > **Account Details**. It is no secret. On GitHub: **Settings** > **Secrets and variables** > **Actions** > **Variables** > **New repository variable**, name `CLOUDFLARE_ACCOUNT_ID`.
9. **Start.** On GitHub: **Actions** > **Check and put online** > **Run workflow**. When it is green, the site is online and is what we built.

### Switches

Cloudflare can change a page on its way, or keep readers out. All of this is in the domain getsenn.dev, except Web Analytics.

| Where | Switch | Set it to |
|---|---|---|
| **Security** > **Settings** | **Email Address Obfuscation** | Off. It is on by default, and it adds a script |
| | **Bot fight mode** | Off. It adds a script |
| | **AI Labyrinth** | Off. It adds hidden links |
| | **Enable Bot Preference Sync** | Off. It can write into `robots.txt` |
| | **AI Crawler and Agent access policies** | **Allow** for Search and Agent. Otherwise an AI tool cannot read `/agents.md` |
| | **Browser integrity check** | Off. It is on by default, and it turns away simple tools that read `/agents.md` |
| | **Hotlink Protection** | Off. It can stop the picture for chats |
| **Speed** > **Settings** > **Content Optimization** | **Rocket Loader** | Off. It changes how scripts load |
| | **Speed Brain** | Off. On the free plan it is on by default, and it adds a header |
| **Network** | **Network Error Logging Monitoring** | Off. It makes browsers report to Cloudflare |
| **SSL/TLS** > **Edge Certificates** | **Always Use HTTPS** | On |
| **Web Analytics**, in the account | getsenn.dev > **Manage site** | **Disable**, if the site is in the list |

After a change here, run `node check-online.mjs`. It needs a fresh `npm run build` of what is online.

### Logs

A new Worker keeps logs of its visits, called Workers Logs. Ours does not: `observability` in [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc) switches them off with every upload. The "Hello World" from step 2 still has them, until step 9.

To see that they are off, after an upload: **Workers & Pages** > `getsenn-dev` > **Settings** > **Observability**. If somebody switches them on there, they stay on until the next upload.

### Go back to the version before

In Cloudflare: **Workers & Pages** > `getsenn-dev` > **Deployments** > the three dots beside the version > **Rollback**. No build is needed. Then take the change back on `main` too, because the next upload comes from there.

### When the docs change

Dependabot looks at senn-app/senn once a week. When there is something new, it opens a pull request that moves `program` to the newest commit. The check runs on it, and nothing goes online until a person merges it. It also comes when only code changed. For something urgent, do it by hand as in [Where the docs come from](#where-the-docs-come-from).

A new page in `docs/` makes that check fail until it is in `pages.json`.

## Licence

Apache-2.0, see [LICENSE](LICENSE). The typeface is Atkinson Hyperlegible Next and Mono, under the SIL Open Font License. The letters in the sketches are Excalifont, under the same licence.
