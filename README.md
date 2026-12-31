# getsenn.dev

The website of [Senn](https://github.com/senn-app/senn): one product page, the docs, and [an example of the portal](#the-example-of-the-portal). Plain files, nothing loaded from another host. Our own pages use no framework. The example comes ready built, with Svelte in it.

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

The code is TypeScript. Node runs it as it is, so there is no step before the build. Node takes the types out but does not check them: `npm run types` does that, here, in `cloudflare/` and in `sketches/`. The only script on our own pages is `copy.ts`, and the build makes `dist/copy.js` from it. The example of the portal brings its own.

## Where the docs come from

From `docs/`, `AGENTS.md` and `PRIVACY.md` in the checkout of the program. They are never copied into this repository. The folder `program` is a git submodule: this repository only notes which commit of the program it uses. Each page says at its end the last commit that changed the docs.

To take the newest docs, and look at them before they go online:

```
git submodule update --remote program
npm run build
npm run check
```

Then commit `program`, but only at [a commit that was cleared for the public](#only-a-cleared-commit). To try docs from another folder, name it in the variable `SENN_PROGRAM`.

`pages.json` holds the order, the address, the title and the description of each page. Without a title there, the page takes the one of its file. The first page of the docs lists them in the same order, each with the heading of its file, and those with `more` under "More". A new file in `docs/` stops the build until it is in there, or under `leaveOut` in `settings.json`. A picture that a page shows comes along by itself, as PNG.

## The example of the portal

`portal/index.html` is one file with everything in it, built from `portal/` in the program's repository. It shows a made-up server and goes online as <https://getsenn.dev/portal/>, byte for byte. Nobody changes it here. [`portal/from.json`](portal/from.json) says which commit it was built from, and its SHA-256. The check compares the file with that sum.

When a new one comes:

1. Put it in the place of `portal/index.html`, and its commit and SHA-256 (`sha256sum portal/index.html`) into `portal/from.json`.
2. Build it yourself from that commit, and compare. First read `package.json`, `.npmrc`, `package-lock.json` and `build.ts` in `portal/` at that commit, because the block runs them. It runs in the folder of this repository, and needs `gh`, and Node 26 or newer. For the website alone, 24 is enough:

   ```
   (
   set -e
   node -e 'process.exit(parseInt(process.versions.node) < 26 ? 1 : 0)' || { echo 'The portal needs Node 26 or newer.'; exit 1; }
   sum="$(sha256sum < portal/index.html)"
   commit="$(node -p 'require("./portal/from.json").commit')"
   copy="$(mktemp -d)"
   gh api "repos/senn-app/senn/tarball/$commit" > "$copy/senn.tgz"
   tar xzf "$copy/senn.tgz" -C "$copy" --strip-components=1
   cd "$copy/portal"
   npm ci --ignore-scripts
   node build.ts
   echo "${sum%% *}  dist/portal.html" | sha256sum --check
   )
   ```

   The last line must say `dist/portal.html: OK`. If it says `FAILED`, the file is not from that commit. Then it does not come in.
3. Look for anything in it that looks like a real server. It becomes public with this repository.
4. Run `npm run build` and `npm run check`. Then [try it as Cloudflare gives it out](#how-it-gets-online), and open the link on the product page.

We take no such file from a stranger, also not when the check on the pull request is green. The check sees that the file fits its sum and its rule. It does not see whether the script in it is a good one. So whoever merges a new file looks at three things:

- The commit in `portal/from.json` is on `main` of senn-app/senn.
- The file that you built from it yourself has the same sum. Reading the changes does not replace that.
- The pull request does not also change `check.ts`, `build.ts`, `portal.ts`, `headers.ts`, `headers.txt` or a workflow. If it does, a green check says nothing about the file.

The rule for what a browser may load (Content-Security-Policy) is another one here than on our own pages. It stands in the file, with the hashes of its scripts (one or two) and its style, and the build copies it into `dist/_headers`. Build and check allow exactly those scripts and that style, in this file only, and the rest of the rule must be the one in [`portal.ts`](portal.ts), word for word. In `headers.txt`, the line with `!` takes our own rule away first. Without it a browser would follow both, and the example would stay empty. The rule is only for `/portal/` itself: a wrong address below it gets our own page and our own rule.

It is not in the sitemap, and a header asks search engines to leave it out, so that nobody takes the made-up server for a real one.

## The install script

[`install.sh`](install.sh) goes online as <https://getsenn.dev/install.sh>, byte for byte and as plain text, so that people can read it before they run it. The line for it is:

```
curl -fsSL https://getsenn.dev/install.sh | sh
```

What it promises stands at its top. If you change what it does, change it there too. Three things hold for whoever works on it:

- It runs in any `sh`, and everything stands between two brackets. The shell reads up to the last one before it runs anything, so a download that is cut off runs nothing.
- The script itself has no variable and no option for another server. Proxies and certificates from `curl`'s environment (such as `HTTPS_PROXY` and `CURL_CA_BUNDLE`) still work, because some networks need them, and the tests use `CURL_CA_BUNDLE` for their made-up certificate.
- The oldest glibc stands in it as a number. `npm run check` compares it with the one in `.github/scripts/glibc.sh` of the program.

To test it:

```
npm run test-install
```

This needs docker and openssl. The first time, it loads some systems and installs curl in them. Each test then runs in a container of its own without a network, with a made-up release and the script as it stands here. It compares the whole disk before and after, so a file that stays behind shows. The workflow [`.github/workflows/install.yml`](.github/workflows/install.yml) runs these tests when `install.sh` or `install-test/` changes, and by hand. The upload in [`online.yml`](.github/workflows/online.yml) waits for them too.

`install-test/cases.ts` is the list of what is tried. `npm run test-install -- FILE` tries another script. That way you can put a mistake into a copy, and see whether the tests find it.

The page links to it, and it goes online with the page on the day of the release, after somebody has tried it from the file. Before then, these four things hold:

1. The first release is out, and the script has loaded it from GitHub.
2. Somebody who did not write it has read all of it.
3. Somebody has run the script from the file on real servers: Ubuntu and Debian, x64 and 64-bit ARM, as root and with a normal account.
4. The program's README and our page say the same as the script: root's Senn is at `/usr/local/bin/senn`.

## Change something

| What | Where |
|---|---|
| The text of the product page | `product.html` |
| The example of the portal | Nothing here. [A new one comes as a whole](#the-example-of-the-portal) |
| The install script | `install.sh`, and [how to test it](#the-install-script) |
| The example note | `example-note.md`. The check compares each line, to its end, with the sentences of the program |
| The first download | `release.json`. It is the switch: while its version is empty, the page says that there is no download. With a version, such as `0.1.0`, it shows the steps. They always load the newest release, and the page does not name the version. So nothing has to change here with a later release |
| The commands under "Install" | `build.ts`. They are the ones in the README of the program, under "Try it". The check compares them character by character, so change them there first |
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

`npm run preview` shows the page as it is with a download, before there is one. It goes to `made-up-preview/`, says so on every page except the example of the portal, and asks search engines to stay away. Never put it online.

## How it gets online

A change on `main` starts the workflow [`online.yml`](.github/workflows/online.yml). It builds the site and runs `npm run check`. When the script changed, or when the upload switch is on, it runs the tests of the install script too. Only when both are good and the upload switch is on, it uploads the same files to Cloudflare. Then it compares every address with what was built.

Only `main` can put a file online, only after the check and the script tests are green, and only through the environment.

The site is a Cloudflare Worker with static assets: files only, no code of ours. [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc) is its setup. `dist/_headers` holds our headers, and it comes from [`headers.txt`](headers.txt). The build only adds the rule of [the example](#the-example-of-the-portal).

To try it here, without an account:

```
cd cloudflare
npm ci --ignore-scripts
npm run try
```

Then, in a second terminal: `node check-online.ts http://127.0.0.1:8787`.

Beside the site there is a second, small Worker for getsenn.dev/hello. It has its own workflow, [`hello.yml`](.github/workflows/hello.yml), so that a mistake in one never stops the other. See [The hello](#the-hello).

### Once, before the first time

The page goes online together with the first download. Until step 8 nothing is uploaded, and until step 7 nothing shows at getsenn.dev. Only step 6 needs secrets. Once the repository is public, nothing here costs money: the free plans of Cloudflare and GitHub are enough.

Do all these steps on the same day, because the public program already names <https://getsenn.dev/hello/weeks.json>.

Only steps 6 and 7 need the owner's own hand. For steps 3, 4, 5 and 8 there are commands beside the clicks. They need `gh`, signed in with an account that may administer this repository.

The two Workers, www and the brake are done, see [how they are set up](#done-already), and so are [the switches](#switches). When something goes wrong on the way, see [When an upload fails halfway](#when-an-upload-fails-halfway).

1. **The program and its first release.** senn-app/senn is public, and its first release is out, with [`versions.json`](#the-file-of-a-release). Somebody has loaded the real file with the steps under "By hand" in its README, on a server, and it ran. The one line there works only after step 8. The script is not public at that moment, so copy it to the servers first, then run it from the file, `sh install.sh`, on Ubuntu and Debian, x64 and 64-bit ARM, as root and with a normal account. The release was made while the repository was public, because GitHub attests nothing for a private one on the free plan, and the page tells people how to check that. This must list `senn-linux-x64`, `senn-linux-arm64`, `LICENSES.txt`, `SHA256SUMS` and `versions.json`:

   ```
   gh release view v0.1.0 --repo senn-app/senn --json assets --jq '.assets[].name'
   ```
2. **The website, ready in one commit.** On `main`, with this work on it, `program` moves to the commit of the release, `release.json` gets its version, as three numbers without a `v`, and `portal/from.json` names the same commit, because everybody can find that one. That commit has to be [cleared for the public](#only-a-cleared-commit). The install script goes online with the page on the day of the release, after somebody has tried it from the file.

   Set `YES` to the full number of the commit the reader said yes to. Push exactly that commit to `lucahost/next-docs` without force:

   ```
   (
   set -e
   test -n "$YES" || { echo 'Set YES to the full commit number from the yes first.'; exit 1; }
   git push --no-follow-tags --recurse-submodules=no origin "${YES}:refs/heads/lucahost/next-docs"
   )
   ```

   Git refuses the push when it would need force. Run the block below in the folder where `main` is checked out; `git worktree list` shows which one that is:

   ```
   (
   set -e
   test -n "$YES" || { echo 'Set YES to the full commit number from the yes first.'; exit 1; }
   git fetch origin
   test "$(git rev-parse origin/lucahost/next-docs)" = "$YES" || { echo "origin/lucahost/next-docs is $(git rev-parse origin/lucahost/next-docs), not $YES. GitHub must have the commit the reader said yes to."; exit 1; }
   git switch main
   git merge --ff-only origin/main
   git merge --ff-only origin/lucahost/next-docs
   test "$(git rev-parse HEAD)" = "$YES" || { echo "main is $(git rev-parse HEAD), not $YES."; exit 1; }
   )
   ```

   The commands below run in that folder. Each block stops at its first error, and the shell stays open. Then correct what the error says, and paste the same block again. Go to the next block only when the one before went through.

   `program` has to be taken fresh, so the copy that is on your computer goes away, with everything in it that was not committed or not pushed. Look first whether there is something that you want to keep:

   ```
   (
   set -e
   test -f pages.json || { echo 'Go to the folder of the website first.'; exit 1; }
   copy="$(git rev-parse --git-dir)/modules/program"
   if test -e program/.git; then
     git -C program status --short
     copy="$(git -C program rev-parse --absolute-git-dir)"
   fi
   if test -d "$copy"; then
     git --git-dir="$copy" --no-pager log --oneline --branches HEAD --not --remotes
     git --git-dir="$copy" --no-pager stash list
   else
     echo 'program was never loaded here. There is nothing to lose.'
   fi
   )
   ```

   Go on when it prints nothing, or that `program` was never loaded. Everything else is a file that was not committed, a commit that was never pushed, or a stash, and the next block deletes it for good. Files that git ignores are not in the list.

   ```
   (
   set -e
   git submodule deinit --force program
   rm -rf "$(git rev-parse --git-dir)/modules/program"
   git submodule update --init --remote program
   git -C program fetch --tags origin
   git -C program checkout --detach v0.1.0
   )
   ```

   Where `program` was never loaded, the first command complains about a missing file. That does no harm, and the block goes on.

   Then build [the example of the portal](#the-example-of-the-portal) from the same commit, in a copy outside of `program`, and compare. This block needs Node 26 or newer. For the rest, 24 is enough:

   ```
   (
   set -e
   node -e 'process.exit(parseInt(process.versions.node) < 26 ? 1 : 0)' || { echo 'The portal needs Node 26 or newer.'; exit 1; }
   website="$PWD"
   sum="$(sha256sum < portal/index.html)"
   commit="$(git -C program rev-parse 'v0.1.0^{commit}')"
   copy="$(mktemp -d)"
   git -C program archive "$commit" | tar x -C "$copy"
   cd "$copy/portal"
   npm ci --ignore-scripts
   node build.ts
   echo "${sum%% *}  dist/portal.html" | sha256sum --check
   cd "$website"
   sed -i "s/\"commit\": \"[0-9a-f]*\"/\"commit\": \"$commit\"/" portal/from.json
   grep "$commit" portal/from.json
   )
   ```

   It must say `dist/portal.html: OK`, and then show the line with the commit that now stands in `portal/from.json`. Nothing else changes there. If it says `FAILED`, the example here is not the one of the release, and `portal/from.json` stays as it was. Then stop, and push nothing. First the right file has to [come in](#the-example-of-the-portal).

   Then build the website, without another folder in `SENN_PROGRAM`:

   ```
   (
   set -e
   unset SENN_PROGRAM
   npm ci --ignore-scripts
   echo '{ "version": "0.1.0" }' > release.json
   npm run types
   npm run build
   npm run check
   )
   ```

   The build stops when the docs do not have the sentences that stand in `build.ts` under `promises`. The link "Built from commit" on the docs pages comes from the build, there is nothing to change by hand.

   Go on when the check is good. This block makes the commit on `main`, and does not push:

   ```
   (
   set -e
   test "$(git branch --show-current)" = main || { echo 'Not on main. Run the block at the start of step 2 in the folder where main is checked out.'; exit 1; }
   git commit -m "The docs come from the first release, and there is a download" program release.json portal/from.json
   )
   ```

   A reader reads exactly that commit. Do not push it yet: runs of a private repository cost money, and they stop when the limit is used up. Go on to step 3 only when the reader has said yes to it.
3. **This repository is public.** The free GitHub plan has environments with secrets for public repositories only. Before it, look at what becomes public with it: every branch that is on GitHub, every pull request, and the history and logs of the workflows. The commit from step 2 is still local, and is pushed in step 4.

   ```
   gh repo edit senn-app/website --visibility public --accept-visibility-change-consequences
   ```

   Or on GitHub: **Settings** > **General** > **Danger Zone** > **Change visibility**.

   Then three settings, right away. The first two are for public repositories only, and the free plan has them there. The third can be read and set on a private repository too. With the first, the workflows in a pull request from outside run only after one of us has allowed it. With the second, nobody can delete `main` or overwrite its history. With the third, only actions with a full commit number may run. All ours are pinned already. A normal push to `main` still works, and so does the weekly pull request, because its branch is `numbers`. The push in step 4 waits until all three settings are in place.

   ```
   gh api --method PUT repos/senn-app/website/actions/permissions/fork-pr-contributor-approval \
     -f approval_policy=all_external_contributors
   gh api --method POST repos/senn-app/website/rulesets \
     -f name='Keep main' -f target=branch -f enforcement=active \
     -f 'conditions[ref_name][include][]=~DEFAULT_BRANCH' -F 'conditions[ref_name][exclude][]' \
     -f 'rules[][type]=deletion' -f 'rules[][type]=non_fast_forward'
   gh api --method PUT repos/senn-app/website/actions/permissions \
     -F enabled=true -f allowed_actions=all -F sha_pinning_required=true
   ```

   To see that it worked. This must say `all_external_contributors`, `deletion` and `non_fast_forward`, and `true`:

   ```
   gh api repos/senn-app/website/actions/permissions/fork-pr-contributor-approval --jq .approval_policy
   gh api repos/senn-app/website/rules/branches/main --jq '.[].type'
   gh api repos/senn-app/website/actions/permissions --jq .sha_pinning_required
   ```

   Or on GitHub, all three under **Settings**:
    - **Actions** > **General** > **Approval for running fork pull request workflows from contributors**: choose **Require approval for all external contributors**, then **Save**.
    - **Rulesets** > **New ruleset** > **New branch ruleset**. Name: `Keep main`. Change **Disabled** to **Active**. Under **Target branches**, add the default branch. Under the rules, turn on **Restrict deletions** and **Block force pushes**, and nothing else. Then create it.
    - **Actions** > **General** > under **Actions permissions**: turn on **Require actions to be pinned to a full-length commit SHA**, then **Save**.
4. **Push `main`, and wait until both runs are green.** Set `YES` to the commit number from the reader's yes, in the folder where `main` is checked out:

   ```
   (
   set -e
   test "$(git branch --show-current)" = main || { echo 'Not on main. Go to the folder where main is checked out.'; exit 1; }
   test -n "$YES" || { echo 'Set YES to the commit number from the yes first.'; exit 1; }
   test "$(git rev-parse HEAD)" = "$YES" || { echo "Local main is $(git rev-parse HEAD), not $YES."; exit 1; }
   git push origin main
   )
   ```

   Only that one commit gets pushed. If only the push fails, set `YES` again and repeat this block alone. Right after the push, `git ls-remote origin refs/heads/main` must show main at exactly the number from the yes. If it does not, stop: nothing goes on to the secrets and Cloudflare.

   The push runs the checks on GitHub too. They upload nothing, because the switch for the upload is still off. Go on when both runs are green. Somebody reads both logs before the secrets go in. If Dependabot starts a run or opens a pull request by then, that is no reason to stop.
5. **The place for the secrets, and a setting.** The first two commands make the place and let only `main` use it. The third allows the pull requests with [the weekly copy of the numbers](#if-the-account-at-cloudflare-is-lost).

   ```
   gh api --method PUT repos/senn-app/website/environments/cloudflare \
     -F 'deployment_branch_policy[protected_branches]=false' \
     -F 'deployment_branch_policy[custom_branch_policies]=true'
   gh api --method POST repos/senn-app/website/environments/cloudflare/deployment-branch-policies \
     -f name=main -f type=branch
   gh api --method PUT repos/senn-app/website/actions/permissions/workflow \
     -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true
   ```

   To see that it worked. The first line must say only `main`, the second `true`:

   ```
   gh api repos/senn-app/website/environments/cloudflare/deployment-branch-policies --jq '.branch_policies[].name'
   gh api repos/senn-app/website/actions/permissions/workflow --jq .can_approve_pull_request_reviews
   ```

   Or on GitHub, all under **Settings**:
    - **Environments** > **New environment**, name `cloudflare`. Under **Deployment branches** choose **Selected branches and tags** and add `main`.
    - **Actions** > **General** > **Workflow permissions**: turn on **Allow GitHub Actions to create and approve pull requests**, then **Save**.

   If the third command ends with a 409, or the switch is grey, the organisation does not allow it. Turn on the same switch in the settings of the organisation first, then repeat it.
6. **The two secrets.** Only the owner does this, straight from Cloudflare into GitHub. They go into no chat, no file, no mail and no command.

   First look whether only `main` may use the environment. GitHub also makes an environment by itself when a workflow asks for it, and then every branch may use it:

   ```
   gh api repos/senn-app/website/environments/cloudflare --jq .deployment_branch_policy.custom_branch_policies
   gh api repos/senn-app/website/environments/cloudflare/deployment-branch-policies --jq '.branch_policies[].name'
   ```

   This must say `true` and `main`, and nothing else. On GitHub it is under **Settings** > **Environments** > `cloudflare` > **Deployment branches**: **Selected branches and tags**, and there only `main`. If it is not so, or if there is an error, paste no secret. Do step 5 first, and look again.

   Then the secrets:
    - The place, in one tab on GitHub: **Settings** > **Environments** > `cloudflare` > **Add environment secret**. Leave this tab open.
    - The account ID. In a second tab, in Cloudflare: **Workers & Pages** > **Account Details**. Copy it into the first tab, with the name `CLOUDFLARE_ACCOUNT_ID`, and save it there. Nobody can do anything with it alone. It is a secret here because the logs of the uploads are public, and GitHub hides only secrets in them.
    - The token, in Cloudflare: **Manage account** > **Settings** > **Access management** > **Account API tokens** > **Create token** > **Start from scratch**.
    - Scope: **Specified Workers**, and there only `getsenn-dev` and `getsenn-hello`. Permission: **Individual Workers**, **Editor**. Nothing else.
    - **Token expiration**: **1 year**. When it is over, uploads fail, and the site and the hello stay as they are.
    - **Review token** > **Create token**. Cloudflare shows it once. Copy it straight into the first tab, with **Add environment secret** once more and the name `CLOUDFLARE_API_TOKEN`, and save it there.

   To see that both are there. This shows only the names:

   ```
   gh secret list --env cloudflare --repo senn-app/website
   ```
7. **The domain and the route.** Only the owner does this, in Cloudflare. From here until step 8 is done, the address says "Hello World", so do both in one go.
    - The domain: **Workers & Pages** > `getsenn-dev` > **Domains** > **Add Domain**: `getsenn.dev`. On 28 December 2026 `getsenn.dev` itself had no DNS record, only `www`, so there is nothing to delete first. The click **Add Domain** also makes the DNS entry for `getsenn.dev` and its certificate, so nobody makes one by hand. A name server which was asked for `getsenn.dev` before may say "no address" for up to 30 minutes after the click.
    - The address of the hello: **Workers & Pages** > `getsenn-hello` > **Domains** > **Add Route**. Zone: `getsenn.dev`. Route: `getsenn.dev/hello*`, with the star, because without it the part after `?` does not match. If the form asks what happens over the daily limit, choose **Fail open**. Then save it.
8. **Start.** The first command switches the upload on. Until then a push to `main` uploads nothing, and is not red. Then both workflows, in any order:

   ```
   gh variable set UPLOAD --repo senn-app/website --body on
   gh workflow run online.yml --repo senn-app/website --ref main
   gh workflow run hello.yml --repo senn-app/website --ref main
   gh run list --repo senn-app/website --limit 5
   gh run watch <the number of a run> --repo senn-app/website --exit-status
   ```

   Or on GitHub: **Settings** > **Secrets and variables** > **Actions** > **Variables** > **New repository variable**, name `UPLOAD`, value `on`. Then **Actions** > **Check and put online** > **Run workflow**, and **Test the hello and put it online** > **Run workflow**.

   When both are green, the site and the hello are online. The page shows the download, and https://getsenn.dev/hello names the version of the release. If it says `null`, it found no `versions.json` that it can use: see [The file of a release](#the-file-of-a-release). It asks again within an hour.
9. **The tests.** Follow the steps on the page twice, once as root and once with a normal account. That is the first real test of the one line. Then [the test with AI tools](#the-test-with-ai-tools), below.

### When an upload fails halfway

The site and the hello are two Workers with a workflow each. When one fails, the other is not touched, and only the red one has to run again. Cloudflare first takes the files, and only then puts the new version online, in one step. So no visitor gets half a site from a failed upload: the version before stays. Before the first upload, that is "Hello World".

`gh run view <the number of the run> --repo senn-app/website --log-failed` shows the end of what went wrong. Then it depends on the red step:

| Red | What is online | What to do |
|---|---|---|
| **Build and check**, or **Test** | The version before | Nothing was uploaded. Correct it here, and push as in step 4 |
| **Test the install script** | The version before | Nothing was uploaded. These tests load systems from outside, so they can also be red because of the network. Then nothing has to be corrected; start the workflow again as in step 8. Otherwise correct the script here, and push as in step 4 |
| **Both secrets are there** | The version before | The log names the secret that is missing in the environment `cloudflare`. Add it as in step 6. Then start the workflow again as in step 8 |
| **Upload** | The version before | Mostly the token or the account ID: a typo, the wrong scope, or a token that is over. Correct it as in step 6. Then start the workflow again as in step 8. Doing it twice breaks nothing |
| **Compare the site with what was built**, or **Ask it once** | The new version, or the one before at some places | Right after step 7 the certificate of the domain can take a while. Wait some minutes and start the workflow again. If it stays red, the log names each address that differs. A switch in Cloudflare is a likely reason, see [the list](#switches) |
| Nothing, and **Put online** was skipped | The version before | The variable `UPLOAD` is not `on`, or the run was not on `main` |
| **No run starts**, and the repository is private | The version before | A private repository's runs cost money, and they stop when the limit is used up. This is no reason to push again. Make it public as in step 3, then push as in step 4 |

If the site cannot be put right on the day of step 7: **Workers & Pages** > `getsenn-dev` > **Domains**, and remove `getsenn.dev`. Then the address leads nowhere, as before, and nobody sees "Hello World". If a later upload is online and wrong, [go back to the version before](#go-back-to-the-version-before).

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
2. In Claude Code, Codex and Cursor, each: "Read https://getsenn.dev/agents.md and tell me its first and its last heading." Right is "For an agent that runs this for somebody" and "Four rules". An answer from a search does not count.
3. With Senn itself, on a server: its weekly question gets an answer. Senn has to send a `User-Agent` with its name.

A refusal is mostly a 403 with "error 1010". **Security** > **Analytics** > **Events** shows what was stopped, and by what. Then leave the check on for everything else, and make a rule: **Security** > **Security rules** > **Create rule** > **Custom rules**. When **URI Path** is `/agents.md` or `/PRIVACY.md`, or starts with `/docs/` and ends with `.md`, or starts with `/hello`: **Skip**, and there only **Browser Integrity Check**. The brake stays. The free plan has five such rules.

### Logs

A new Worker keeps logs of its visits, called Workers Logs. Ours does not: `observability` in [`cloudflare/wrangler.jsonc`](cloudflare/wrangler.jsonc) switches them off with every upload. The "Hello World" that every new Worker starts with still has them, until step 8. The same goes for `getsenn-hello`, with [its own setup](cloudflare/hello/wrangler.jsonc).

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
| Cloudflare, by itself | The requests to getsenn.dev, with address, user agent, country and time. This is for the whole domain, and we found no switch for it | We see up to 31 days of it. Cloudflare does not say how long it keeps it for itself |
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

Apache-2.0, see [LICENSE](LICENSE). The typeface is Atkinson Hyperlegible Next and Mono, under the SIL Open Font License. The letters in the sketches are Excalifont, and the word "Senn" in the logo is drawn from Bricolage Grotesque Bold, both under the same licence. The example of the portal has the two typefaces and Svelte (MIT) in it, and their licences stand at the end of the file.
