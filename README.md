# getsenn.dev

The website of [Senn](https://github.com/senn-app/senn): one product page and the docs. Plain files, no framework, nothing loaded from another host.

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

The code is TypeScript. Node runs it as it is, so there is no step before the build. Node takes the types out but does not check them: `npm run types` does that, here, in `cloudflare/` and in `sketches/`. The only script on the page is `copy.ts`, and the build makes `dist/copy.js` from it.

## Where the docs come from

From `docs/`, `AGENTS.md` and `PRIVACY.md` in the checkout of the program. They are never copied into this repository. The folder `program` is a git submodule: this repository only notes which commit of the program it uses. Each page says at its end the last commit that changed the docs.

To take the newest docs, and look at them before they go online:

```
git submodule update --remote program
npm run build
npm run check
```

Then commit `program`, but only at [a commit that was cleared for the public](#only-a-cleared-commit). To try docs from another folder, name it in the variable `SENN_PROGRAM`.

`pages.json` holds the order, the address, the title and the description of each page. Without a title there, the page takes the one of its file. The first page of the docs lists them in the same order, and those with `more` under "More". A new file in `docs/` stops the build until it is in there, or under `leaveOut` in `settings.json`. A picture that a page shows comes along by itself, as PNG.

## Change something

| What | Where |
|---|---|
| The text of the product page | `product.html` |
| The example note | `example-note.md`. The check compares each line, to its end, with the sentences of the program |
| The first download | `release.json`. It holds only the version, such as `0.1.0`, and changes with every release. While it is empty, the page says that there is no download |
| The logo and the icons | `logo/` |
| The picture for chats | `sketches/share.ts`. It makes `logo/share.png`, 1200 x 630, from the logo and the heading |
| The sketches | `sketches/*.excalidraw`, on [excalidraw.com](https://excalidraw.com). Each has a tall one for phones |

After a change to a sketch or to `logo/favicon.svg`, make the pictures and icons again:

```
cd sketches
npm ci --ignore-scripts
npm run draw
```

After a change to `logo/logo.svg` or to the heading of the product page, make the picture for chats again, with `npm run share` as the last line. The heading stands in `sketches/share.ts` a second time.

After a change to the code in `sketches/`, run `npm run types` there. No workflow does it.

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

Then, in a second terminal: `node check-online.ts http://127.0.0.1:8787`.

Beside the site there is a second, small Worker for getsenn.dev/hello. It has its own workflow, [`hello.yml`](.github/workflows/hello.yml), so that a mistake in one never stops the other. See [The hello](#the-hello).

### Once, before the first time

The page goes online together with the first download. Until step 6 nothing is uploaded, and until step 7 nothing shows at getsenn.dev. Only step 4 creates a secret. Nothing here costs money: the free plans of Cloudflare and GitHub are enough.

The two Workers, www and the brake are done, see [how they are set up](#done-already), and so are [the switches](#switches).

1. **The program and its first release.** senn-app/senn is public, as a new repository with one first commit. Its first release is out, with [`versions.json`](#the-file-of-a-release). The commit that `program` points to here does not exist there, so every build fails until it is moved, to [a commit that was cleared for the public](#only-a-cleared-commit). Its docs must have the sentences that stand in `build.ts` under `promises`, or the build stops. The release was made while the repository was public, because GitHub attests nothing for a private one, and the page tells people to check that. Put its version into `release.json`, as three numbers without a `v`, and then, in this repository:

   ```
   git submodule update --init --remote program
   git -C program checkout <the cleared commit>
   npm run build
   npm run check
   git commit -m "The docs come from the new repository, and there is a download" program release.json
   ```

   The link "Built from commit" on the docs pages then leads to a commit that exists. It comes from the build, there is nothing to change by hand.
2. **This repository is public**, and this work is on `main`. The free GitHub plan has environments with secrets for public repositories only.
3. **The place for the secret.** On GitHub, in this repository: **Settings** > **Environments** > **New environment**, name `cloudflare`. Under **Deployment branches** choose **Selected branches and tags** and add `main`. Then select **Add environment secret**, type the name `CLOUDFLARE_API_TOKEN`, and leave this tab open.
4. **The secret.** In a second tab, in Cloudflare: **Manage account** > **Settings** > **Access management** > **Account API tokens** > **Create token** > **Start from scratch**.
    - Scope: **Specified Workers**, and there only `getsenn-dev` and `getsenn-hello`. Permission: **Individual Workers**, **Editor**. Nothing else.
    - **Token expiration**: **1 year**. When it is over, uploads fail, and the site and the hello stay as they are.
    - **Review token** > **Create token**. Cloudflare shows it once. Copy it straight into the tab from step 3 and save it there. It goes into no chat, no file and no mail.
5. **The weekly copy of the numbers.** On GitHub: **Settings** > **Actions** > **General** > **Workflow permissions**: turn on **Allow GitHub Actions to create and approve pull requests**, then **Save**. If it is grey, turn it on in the settings of the organisation first.
6. **The switch for the upload.** In Cloudflare, copy the **Account ID** from **Workers & Pages** > **Account Details**. It is no secret. On GitHub: **Settings** > **Secrets and variables** > **Actions** > **Variables** > **New repository variable**, name `CLOUDFLARE_ACCOUNT_ID`.
7. **The domain.** **Workers & Pages** > `getsenn-dev` > **Domains** > **Add Domain**: `getsenn.dev`. If the domain has a `CNAME` record for `getsenn.dev` itself, delete that first. From here until step 9 is done, the address says "Hello World". So do steps 7 to 9 in one go.
8. **The address of the hello.** **Workers & Pages** > `getsenn-hello` > **Domains** > **Add Route**. Zone: `getsenn.dev`. Route: `getsenn.dev/hello*`, with the star, because without it the part after `?` does not match. If the form asks what happens over the daily limit, choose **Fail open**. Then save it.
9. **Start.** On GitHub: **Actions** > **Check and put online** > **Run workflow**, and then **Test the hello and put it online** > **Run workflow**. When both are green, the site and the hello are online. Until the first release has its [`versions.json`](#the-file-of-a-release), the hello answers that it knows no version, and counts nothing.
10. **The test with AI tools.** See [below](#the-test-with-ai-tools).

### Done already

This is only for the case that somebody has to do it again.

- **The two Workers.** In the Cloudflare dashboard: **Workers & Pages** > **Create** > **Start with Hello World!**. Name it `getsenn-dev`, exactly so, and select **Deploy**. Then the same again with the name `getsenn-hello`. A token for single Workers needs Workers that exist. In each of them, on the tab **Domains**, under **Worker URL**, turn off both switches, **Production** and **Preview**. Then the Worker has no address at workers.dev.
- **www.** In the domain:
  - **DNS** > **Records**: add an `A` record, name `www`, address `192.0.2.0`, **Proxied**. The address is a placeholder.
  - **Rules** > **Overview** > **Create rule** > **Redirect Rule**. Name: `www to getsenn.dev`. With **Wildcard pattern**. **Request URL**: `http*://www.getsenn.dev/*`. **Target URL**: `https://getsenn.dev/${2}`. **Status code**: `301`. **Preserve query string**: on. Then **Deploy**. A warning says that the rule may not apply to your traffic. It takes the `http*` of the pattern for a host name. Choose **Ignore and deploy rule anyway**, not **Create a new proxied DNS record**.
- **The brake.** In the domain: **Security** > **Security rules** > **Create rule** > **Rate limiting rules**. Name: `Limit for the hello`. When **URI Path** starts with `/hello`, with the same **IP**, more than `10` requests in `10 seconds`: **Block**, for `10 seconds`. On the free plan IP, 10 seconds and Block are the only choices, and there is one such rule. Then **Deploy**, and once more when it asks "Deploy rule to production?". The rule stops a single machine from using up the free calls of a day.

### Switches

These are set, there is nothing to do. The list says how, and why. Cloudflare can change a page on its way, or keep readers out. All of this is in the domain getsenn.dev, except Web Analytics.

| Where | Switch | Set it to |
|---|---|---|
| **Security** > **Settings** | **Email Address Obfuscation** | Off. It is on by default, and it adds a script |
| | **Bot fight mode** | Off. It adds a script |
| | **AI Labyrinth** | Off. It adds hidden links |
| | **AI Crawler and Agent access policies** | **Allow** for **Search** and **Agents**. Otherwise an AI tool cannot read `/agents.md` |
| | In the same dialog: **Enable Bot Preference Sync** | Off. It can write into `robots.txt` |
| | **Browser integrity check** | On. We turn a protection off only when we have to. It can turn away simple tools, so there is [a test](#the-test-with-ai-tools) |
| | **Hotlink Protection** | Off. It can stop the picture for chats |
| **Speed** > **Settings** > **Content Optimization** | **Rocket Loader** | Off. It changes how scripts load |
| | **Speed Brain** | Off. On the free plan it is on by default, and it adds a header |
| **Network** | **Network Error Logging** | Off. It makes browsers report to Cloudflare |
| **SSL/TLS** > **Edge Certificates** | **Always Use HTTPS** | On |
| **Web Analytics**, in the account | getsenn.dev > **Manage site** | **Disable**, if the site is in the list |

After a change here, run `node check-online.ts`. It needs a fresh `npm run build` of what is online.

### The test with AI tools

Cloudflare's Browser integrity check stops callers without a `User-Agent`, or with an unusual one. That can hit an AI tool that reads `/agents.md`, and Senn when it asks the hello. `check-online.ts` does not notice it, because it sends a name of its own. Test it on getsenn.dev: at a workers.dev address this check is always on.

1. From a shell. Each line must say 200, only the one without a `User-Agent` may be refused:

   ```
   for u in https://getsenn.dev/agents.md 'https://getsenn.dev/hello?v=0.0.0&age=1'; do
     echo "$u"
     curl -s -o /dev/null -w '%{http_code} curl\n' "$u"
     curl -s -o /dev/null -w '%{http_code} without a User-Agent\n' -A '' "$u"
     wget -q -O /dev/null "$u" && echo '200 wget' || echo 'refused: wget'
     python3 -c 'import sys, urllib.request as r; print(r.urlopen(sys.argv[1]).status, "python")' "$u"
     node -e 'fetch(process.argv[1]).then(r => console.log(r.status, "node"))' "$u"
   done
   ```

   Version 0.0.0 was never released, so the hello does not count these calls.
2. In Claude Code, Codex and Cursor, each: "Read https://getsenn.dev/agents.md and tell me its first and its last heading." Right is "For an agent that runs this for somebody" and "Three rules". An answer from a search does not count.
3. With Senn itself, on a server: its weekly question gets an answer. Senn has to send a `User-Agent` with its name.

A refusal is mostly a 403 with "error 1010". **Security** > **Analytics** > **Events** shows what was stopped, and by what. Then leave the check on for everything else, and make a rule: **Security** > **Security rules** > **Create rule** > **Custom rules**. When **URI Path** is `/agents.md` or `/PRIVACY.md`, or starts with `/docs/` and ends with `.md`, or starts with `/hello`: **Skip**, and there only **Browser Integrity Check**. The brake stays. The free plan has five such rules.

### Logs

A new Worker keeps logs of its visits, called Workers Logs. Ours does not: `observability` in [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc) switches them off with every upload. The "Hello World" that every new Worker starts with still has them, until step 9. The same goes for `getsenn-hello`, with [its own setup](cloudflare/hello/wrangler.jsonc).

To see that they are off, after an upload: **Workers & Pages** > `getsenn-dev` > **Settings** > **Observability**. If somebody switches them on there, they stay on until the next upload.

### Go back to the version before

In Cloudflare: **Workers & Pages** > `getsenn-dev` > **Deployments** > the three dots beside the version > **Rollback**. No build is needed. Then take the change back on `main` too, because the next upload comes from there. The same works for `getsenn-hello`, but not back to its "Hello World". It does not touch the numbers.

### When the docs change

Dependabot looks at senn-app/senn once a week. When there is something new, it opens a pull request that moves `program` to the newest commit. The check runs on it, and nothing goes online until a person merges it. It also comes when only code changed. For something urgent, do it by hand as in [Where the docs come from](#where-the-docs-come-from).

#### Only a cleared commit

`program` only moves to a commit that was cleared for the public: somebody has read the docs at that commit and found nothing in them that should not be on the site. The newest commit is not cleared by being the newest, and a green check says nothing about it. This goes for Dependabot's pull requests too. Merge one only when the commit it names is cleared. If an older one is, close the pull request and move `program` there by hand.

A new page in `docs/` makes that check fail until it is in `pages.json`.

## The hello

Once a week Senn asks `https://getsenn.dev/hello?v=0.3.0&age=2` for the newest version. `age` goes from 1 to 4, for how long it has been since that Senn first told its owner about this: up to 4 weeks, up to 12, up to 52, or longer. The answer:

```
{"newest":"0.3.1","security":true}
```

`security` says whether any version newer than the caller's fixes a security bug. When we know no version, `newest` is `null`, and Senn goes on without it.

Each such call counts one row up: week, version, age, count. Everybody can read the table at <https://getsenn.dev/hello/weeks.json>, with the weeks that are over. The numbers are weekly check-ins, not installs.

The code is in [`cloudflare/hello/`](cloudflare/hello). To test it here, without an account, and to run it on http://127.0.0.1:8787/hello:

```
cd cloudflare
npm ci --ignore-scripts
npm run types
npm run test-hello
npm run try-hello
```

The tests use `miniflare`. Its version in `cloudflare/package.json` is the one that `wrangler` brings along: change both together.

### The file of a release

The hello learns of a release from the file `versions.json`, attached to the newest release of senn-app/senn. It has every version that was ever released, in any order:

```
[
  { "version": "0.3.1", "security": true },
  { "version": "0.3.0", "security": false }
]
```

- `version` is three numbers, as `senn version` prints it. `security` is `true` when that version fixes a security bug.
- The hello asks for it at most once an hour. If GitHub does not answer, or anything in the file is wrong, the last good one stays.
- GitHub offers the file as `releases/latest/download/versions.json`. A draft or a pre-release is not "latest".

### What is kept

| Who | What | How long |
|---|---|---|
| We, in the hello | The table: week, version, age, count. And the last good `versions.json`. No address, no user agent, no country, no time | For good |
| We, in this repository | A copy of the public table in `numbers/weeks.json` | For good |
| Cloudflare, by itself | A sample of the requests to getsenn.dev, with address, user agent, country and time. This is for the whole domain, and we found no switch for it | We see up to 31 days of it. Cloudflare does not say how long it keeps it for itself |
| | What the brake or another security rule stopped, with the address | Up to 31 days |
| | How many calls came in when, without addresses | About a month |
| | Earlier states of the table. Whoever has the account can go back to any moment and see how a number grew. This has no switch either | 30 days |

The logs of both Workers are [off](#logs).

### What a stranger can do

- **Make the numbers too high.** Whoever sends calls is counted. We could only stop that with an id or by keeping addresses, and we want neither. The table says so itself. Nobody can write a word into it: only released versions and 1 to 4 count.
- **Use up the free calls**, 100,000 a day for the whole account. Then Senn gets no answer until midnight UTC and goes on without it, and those check-ins are missing. The site stays online, because its files do not count. The brake stops one machine, not many.
- It never costs money. The free plan stops, it does not charge.

### If the account at Cloudflare is lost

Every Monday the workflow [`hello-numbers.yml`](.github/workflows/hello-numbers.yml) copies the public table and proposes it as a pull request. It needs no secret. Not merged is not lost: the same pull request takes the next weeks too. With a new account, a new and empty table takes nothing away from the file. Only the running week is gone.

GitHub stops this workflow after 60 days without any activity in the repository, and says so. Then: **Actions** > **Keep the numbers of the hello** > **Enable workflow**.

## Licence

Apache-2.0, see [LICENSE](LICENSE). The typeface is Atkinson Hyperlegible Next and Mono, under the SIL Open Font License. The letters in the sketches are Excalifont, under the same licence.
