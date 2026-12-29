# Publish the apps

All apps of the repository are published together as one static site. Each
app lives under its own path (`https://<host>/<id>/`), and an overview at `/`
lists them in the order of `apps.json`. "Open" launches an app in a new tab.
An app's name and icon lead to its page, `/apps/<id>/`, with its description,
screenshots, languages, installation help and a Share button, in the
catalog's languages; that page is the address to share. Read this guide before
the first deployment, together with the
installed SDK's `deployment.md` and `pwa.md`
(`node_modules/@sempods/app-sdk/docs/`). The site can go online before the
first app: the overview then says that apps will appear soon.

Start with a local preview of what would go online. Explain in the owner's
language which apps, drafts, screenshots, public contracts and example
records the build includes. Check for private values. A site link, Pod
access, publishing content via MCP and a marketplace listing are separate
decisions. Verify the owner's intent before deploying, changing sharing or
submitting a listing. Keep a private app out of the deployed build entirely.
Use [the listing guide](listing.md) to prepare the app page.

## 1. Choose the addresses once

For a **new free deployment**, recommend [Cloudflare Pages](#cloudflare-pages).
For automatic builds from GitHub, [connect one repository](#connect-one-github-repository)
to get the assigned hostname before recording it below. Each push to
`main` then builds all the apps together.

Keep an existing compatible host and address unless the owner wants to
move. For Netlify, [check the team's plan and visibility](#netlify-tested)
first, including for an address on the owner's own domain.

Ask the owner for:

- **the published origin** (production), for example
  `https://<project>.pages.dev` or an address on the owner's own domain, such
  as `https://apps.example.org`. It becomes part of every app's identity,
  `did:web:<host>:<id>`, with the callback `https://<host>/<id>/callback`.
  Changing it later changes every identity: every sign-in and Pod grant must be
  made again. Confirm that the owner controls this address;
- **a fixed preview address**, optional: an address that always shows the
  latest deploy of one branch, for example a branch named `preview`. It gets its
  own identity and should use a test Pod or a test context.

For example, if Pages assigned `my-apps.pages.dev` and the owner chose
a `preview` branch, record both addresses below. Substitute the actual
hostname in both places. Omit `--preview` and its address for a new site
without a fixed preview.

```sh
pnpm run configure-site --production https://my-apps.pages.dev \
  --preview https://preview.my-apps.pages.dev
```

The command writes `site` in `apps.json` and regenerates every app's
configuration. Local development is unchanged: `pnpm run dev <id>`, plain
builds and tests keep the local identity.

## 2. Build the site

```sh
pnpm run build-site                    # production
pnpm run build-site --profile preview  # the fixed preview address
```

It builds every app into `site-dist/<id>/` with the published identity and
writes the overview, each app's page `apps/<id>/index.html`, `did.json` per
app (`/<id>/did.json`, needed by some Pods), the SDK's licence notices,
`<id>/callback.html` for each callback, `<id>/<route>.html` for each route an
app lists in `apps.json` (in subfolders for a route such as `tasks/add`), a
top-level `404.html` for unknown paths,
and `_redirects` when an app declares resource patterns. It also publishes
what the app is, from its `app.json`: `<id>/app.jsonld` (its description for
the overview, the app store and other readers), `<id>/client.json` (its
client metadata for sign-in servers, not used for sign-in yet),
`<id>/build.json` (every published file of the app with its digest), the
site's list `apps.jsonld` and `_headers`, which lets other sites read the
descriptions, keeps other sites from framing the pages, makes installed
apps check their service worker and manifest on every visit and points each
page to its description. Without apps
it writes the overview with its empty state,
`404.html`, `_headers` and an `apps.jsonld` with no entries. It stops when a
text is missing in a language an app is shown in, as `pnpm run check`
reports it, and when an app's names make `client.json` larger than 5,000
bytes, more than a sign-in server reads. The layout is the same for every
host. Each app also publishes its
[data contract](data.md#describe-the-data-contract), its shapes,
examples and guidance, under `<id>/data/`. A preview build's `_headers`
also asks search engines not to index the site.
`site-dist/` is build output; do not commit it. `apps/<id>/dist` is not
touched, so `pnpm run build` and `pnpm run preview` in an app keep the local
identity.

A conforming sempods Pod checks the `did:web` identity against the callback
address and fetches no DID document. `did.json` serves Pods that also require
one (step 5 of the deployment check).

A build only works on the origin it was made for: the Pod sends each sign-in
back to the callback in the app's identity, and the session lives in that
origin's browser storage. Hosts often serve the same files on other addresses
too, such as the project's default address or one per deploy. Opened there,
an app moves to its callback's origin with the same path, query and fragment
before it starts: the skeleton's `src/main.tsx` calls `moveToCallbackOrigin`
from `@sempods/apps/callback-origin` first. An app without that call stops
with a configuration error instead. Previews on other addresses, such as one
per commit, therefore never show their own build with a working sign-in.
Turn them off or treat them as unusable. A stable address per pull request
can support sign-in. Read the [risks for the Pod](#previews-per-pull-request)
before enabling it.

### Show an app as a draft

An app in `apps.json` is published and listed. To have an app reviewed
before people find it on the overview, set `listing` in its entry in
`apps.json` and build again:

- `"draft"` leaves it off the overview and out of `apps.jsonld`. Its page,
  `https://<host>/apps/<id>/`, is still built: send that address to the
  people who review it. `build-site` prints it. An old link to `/#<id>`
  stays on the overview, so send that address also to people who had the
  app's old link.
- `"draft-listed"` keeps it on the overview, marked as a draft.
- `"published"`, or no `listing`, lists it as usual.

A draft's page shows the mark too and asks search engines not to index
it, and its `app.jsonld` says it is a draft. The app itself does not change:
it opens at `https://<host>/<id>/` with the same identity, and people can
sign in. A draft is not private: anyone with the address can open it, its
page and its files. Keep an app that nobody else may see, both its folder
`apps/<id>/` and its entry in `apps.json`, on a branch that is never
deployed: `pnpm run check` reports a folder without an entry.

### Where screenshots and the app's page appear

- **The app's page**, `https://<host>/apps/<id>/`, is the address to share.
  Its Share button opens the device's share sheet where the browser has one
  and otherwise copies the address. Messengers and social sites build their
  link preview from the page's Open Graph tags: the app's name, description
  and first `wide` screenshot (else its icon), in the catalog's first
  language. The page lies outside the app's path, so an installed app never
  takes it over, and the app's launch address and identity stay
  `https://<host>/<id>/`. An old link to `/#<id>` on the overview leads to
  the page of a listed app.
- **The overview**, `https://<host>/`, gives a link preview the catalog's
  name and description in its first language, without an image.
- **Chrome** shows a larger install dialog with the description and
  screenshots once the manifest has at least one screenshot for the device:
  on Android from Chrome 94 the ones that are not `wide`, on the desktop from
  Chrome 108 the `wide` ones
  ([Chrome's announcement](https://developer.chrome.com/blog/richer-pwa-installation)).
  Chrome calls the dialog experimental and leaves out a screenshot outside
  the limits `pnpm run check` applies, without a message.
- **Safari** on iPhone, iPad (Add to Home Screen) and the Mac (Add to Dock)
  installs a web app by its icon and name; Apple does not document a use of
  manifest screenshots. Do not promise the owner screenshots there.
- **A store or another site** reads the site's list `/apps.jsonld`, one card
  per app, or an app's `/<id>/app.jsonld`, which adds the detail texts; both
  may be read from any origin. Each card has `url`, the launch address and
  identity; `mainEntityOfPage`, the app's page to link and share; `image`,
  the largest icon; and `screenshot`, one `ImageObject` per screenshot with
  `contentUrl`, `width`, `height`, `encodingFormat` and a `caption` per
  language. `inLanguage` lists the languages the app is shown in; `name`,
  `description` and `caption` may hold translations beyond them, for a
  listing in that language. A draft's card has
  `"creativeWorkStatus": "Draft"`; an app with `"listing": "draft"` has
  no card. The overview and each app's page carry the same description in
  their HTML, so search engines read it too, also on GitHub Pages; on
  Netlify, Cloudflare Pages and Workers Static Assets, a `Link` header on
  each page names its JSON-LD document.

## 3. What the host must provide

Every host, whatever it is:

- serves `site-dist/` as static files over HTTPS, with Node from
  `.node-version` and pnpm from `packageManager` when it builds;
- answers `/<id>/`, each route `/<id>/<route>` and
  `/<id>/callback?code=…&state=…` with a first response of `200`, without a
  redirect (`Location` header), with path and query unchanged. The SDK
  recognises the callback only at its exact path;
- for an app with `resources` in `apps.json`, applies the rewrites in
  `site-dist/_redirects`: each resource address, such as
  `/<id>/tasks/<id>`, answers with the app's page and `200`, with the full
  address intact. A [public-page function](public-pages.md) can return
  that page with `404` for a missing record. Keep public assets outside
  these patterns. Cloudflare applies
  [redirect rules](https://developers.cloudflare.com/pages/configuration/redirects/)
  even where a file exists.
- answers `/<id>/did.json` with the JSON document, not with an app page;
- lets any site read `/apps.jsonld`, each `/<id>/app.jsonld` and the
  data contract files it links with the
  header `Access-Control-Allow-Origin: *`. GitHub Pages sends it for every
  file. Netlify, Cloudflare Pages and Workers Static Assets take it from
  the generated `_headers`. Serve the shapes and examples as `text/turtle`
  and the guide as `text/markdown`. For [public reader tools](web-mcp.md), serve
  `app.jsonld` as `application/ld+json` and the linked `data/reading.json`
  as `application/json` with the same public access. On another host,
  configure those headers for the files;
- serves the full generated `Content-Security-Policy` and
  `X-Frame-Options: DENY` by default. Keep the callback protected when
  [allowing framing on specific paths](#script-policy-and-custom-headers).
- serves each app's `sw.js` and `manifest.webmanifest` with
  `Cache-Control: public, max-age=0, must-revalidate`, so an installed app
  sees a new deploy. Serve the manifest as `application/manifest+json`.
  Netlify, Cloudflare Pages and Workers Static Assets take these headers
  from the generated `_headers`. Configure them on other hosts too.
- does not rewrite every path to an `index.html`, which would also replace
  scripts, `sw.js` and `did.json`. Unknown paths show the not-found page;
- keeps the browser's default referrer policy or a stricter one, loads no
  third-party resources on the callback route, and keeps full callback URLs
  out of host and CDN logs;
- delivers the generated pages intact. Disable badges, injected analytics
  and script rewriting before anyone opens them. A browser can block an
  injected script while the HTML containing it stays in the app's cache.

Build command `pnpm run build-site`, publish directory `site-dist`.

Do not add rewrite rules of your own, and none for `/<id>/*`: the files
already answer every path, the generated `_redirects` answers exactly the
declared resource addresses, and a wider rule can replace scripts, `sw.js` and
`did.json`. The SDK's `deployment.md` shows such a rewrite for a single app on
its own site; this layout replaces it with a file per route and a rewrite per
resource pattern. Apps with routes only need no rewrite. Apps with resource
patterns need a host that reads `_redirects`, such as Netlify, Cloudflare
Pages or Workers Static Assets.

Record links kept their full address through sign-in and reload in live tests
on Cloudflare Pages (Direct Upload), Workers Static Assets and Netlify with
the badge off. The tests used preview builds and a simulated Pod.
[Check your deployment](#4-check-the-deployment) with a test record before
sharing links.

### Script policy and custom headers

Publish the pages, assets, worker and `_headers` from the same build.
For production and every preview, `build-site` hashes the catalog scripts
and each app's small loader. The loader preloads the Vite entry and its
static imports with integrity checks while the page loads. On a published
site or preview, `DOMContentLoaded` has already fired when the entry and
its imports run. Start directly in the entry. In code shared with an
earlier script, wait for that event only if `document.readyState === 'loading'`
and start immediately otherwise. Current browsers with CSP `'strict-dynamic'` let
trusted code load its dependencies. Check older browsers and embedded
views before relying on them. Never use an address from a URL parameter,
Pod or page element as a script source in trusted code.

The policy blocks unapproved inline and same-origin script tags, base URL
changes, plugins and framing. It allows workers from the app origin and
leaves the choice of Pod open. Apps sharing an origin still trust one
another. The policy cannot protect against a compromised host or build.

- Import app code through the main module. For a small, reviewed script
  that must run before the splash, use `<script data-sempods-startup>` in
  `apps/<id>/index.html`. The built code must match that source. Run
  `pnpm run check` before pushing. It checks startup scripts even before
  a site is configured. Keep the Vite build and the generated Workbox
  options. Move inline handlers to event listeners. Avoid code requiring
  `eval`.
- Production and preview pages block `blob:` workers. Bundle a worker as a separate
  file on the same origin, for example with
  `new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })`.
- WebAssembly compilation is off by default. If an app needs it, set
  `"wasm": true` on that app's entry in `apps.json` and run
  `pnpm run regenerate`. This adds `'wasm-unsafe-eval'` to the **whole
  site's** script policy, including file workers. A single app, even a
  draft, enables it for every app on the site. JavaScript `eval` and
  `new Function` stay blocked. The local Oxigraph demo needs no opt-in.
- Mark each app that needs WebAssembly. Without the opt-in it works
  locally and fails only in the browser after publication. `check` and
  `build-site` warn when a build contains a `.wasm` file and the app has
  no `wasm` field. They cannot see a module embedded in JavaScript. If the
  app does not use the file, set the field to `false`.
- Only an opted-in PWA precaches its own built `.wasm` files. Its build
  stops when a precached file exceeds Workbox's default of 2 MiB. For a
  larger file, raise the limit in the app's `vite.config.ts` and keep the
  generated options. Test a reload offline.

  ```ts
  VitePWA({
    ...pwa,
    workbox: { ...pwa.workbox, maximumFileSizeToCacheInBytes: 8 * 1024 * 1024 },
  })
  ```

- To withdraw an opt-in, set the field to `false` or remove it, regenerate
  and rebuild. The first opt-in and the last withdrawal trigger an update
  for every installed app. Republish the whole site and check the new
  policy after closing and reopening each app.
- Append unrelated headers after the build. Remove any older rule that
  replaces or detaches the CSP. Keep the framing refusal for sign-in.
  If the owner already embeds a public page, change only `frame-ancestors`
  in a copy of the freshly generated policy for those paths. On Pages
  [detach the earlier headers](https://developers.cloudflare.com/pages/configuration/headers/)
  on the specific paths and set that complete policy. Prefer a narrow
  path such as `/news/articles/*`. If an existing rule covers `/news/*`,
  it also covers sign-in. Restore both protections for `/news/callback`
  **after** the wildcard in `site-headers`. The [framing example](examples/frame-headers.mjs)
  adds the rest of the generated policy to both rules.

  ```text
  /news/*
    ! X-Frame-Options
    ! Content-Security-Policy
    Content-Security-Policy: frame-ancestors https://intranet.example.org
  /news/callback
    ! X-Frame-Options
    ! Content-Security-Policy
    Content-Security-Policy: frame-ancestors 'none'
    X-Frame-Options: DENY
  ```

  Replace the step that appends that file with
  `node node_modules/@sempods/apps/instructions/examples/frame-headers.mjs`
  after each `pnpm run build-site`. Check the public page, the callback
  and an ordinary page. If only a host override changes, also
  change the affected app's source HTML so installed copies refresh it.
- The worker refreshes cached HTML when that app's page, its own scripts
  or a shared CSP directive changes. Changes confined to the catalog or
  another app's hashes do not prompt an update. Until this app next updates,
  its cached policy can still allow a withdrawn hash from elsewhere on the
  same site. To retire it across all installed apps, change each affected
  app's HTML as well. After updating, close every window of the app, reopen
  it and check the response served by its worker.

### Netlify (tested)

Check the team's [Powered by Netlify badge rules](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/)
before choosing a permanent address or changing DNS.

| Team | Public project |
| --- | --- |
| Free, created on or after October 30, 2026 | The badge is mandatory. Recommend [Cloudflare Pages](#cloudflare-pages). |
| Free, created before October 30, 2026 | Turn the badge off before the first visit. New projects start with it on. |
| Credit-based Personal or Pro | Keep the badge off (the default). |
| Other plans | Check the delivered pages even if the plan has no badge setting. |

Use Netlify only where it serves the built scripts unchanged. On an older
Free team the badge added `/.netlify/scripts/hud` even to the callback.
If a host adds a script, stop before sign-in even if CSP blocks it or
the badge is invisible. Recommend [Cloudflare Pages](#cloudflare-pages)
for a new free site.

Check [visibility](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/)
for production and each preview separately. A private page can require
Netlify login and load the same script for its pre-launch toolbar. Leave
access settings to the owner. A login page leaves the app unverified.

Netlify serves `/<id>/callback` from `callback.html` with `200` and the query
intact and `404.html` for unknown paths. Keep the generated `_redirects`.
When the owner chooses Netlify, add the following `netlify.toml` at the
repository root. Omit `[context.preview]` without a fixed preview address.

```toml
[build]
  command = "pnpm run build-site"
  publish = "site-dist"

# The branch whose deploys form the fixed preview address.
[context.preview]
  command = "pnpm run build-site --profile preview"

# Pull request previews have their own addresses and no identity.
[context.deploy-preview]
  command = "echo 'Deploy previews cannot sign in; push to the preview branch.' && exit 1"
```

The owner sets up the project in Netlify; walk them through it in this
order:

1. Agree the project name: the published origin is
   `https://<name>.netlify.app`, unless the site gets an address on the
   owner's own domain (see below). Check that the name is free (`curl`
   answers `404` for that address), run `configure-site` with the published
   origin and push `netlify.toml` and the regenerated files to the branch
   Netlify will build. No app is needed yet.
2. In Netlify: Add new project → Import an existing project → the Git
   provider and this repository, with that branch. Netlify detects the
   workspace and offers an app folder (`apps/<id>`) under "Project to
   deploy": choose "Other (configure manually)", so the base directory stays
   the repository root, then enter build command `pnpm run build-site` and
   publish directory `site-dist`. Functions directory and environment
   variables stay empty. Connect the project right after `configure-site`
   and keep its builds running: the first build publishes the overview with
   its empty state, and each later push, the first app included, publishes
   the site again.
3. The new project takes the repository's name. If it differs from the
   agreed name, rename it under Project configuration → General → Project
   details before anyone signs in; another name is another origin, and its
   apps move to the configured one, which this project does not serve. With
   the owner's own domain, the name only sets the address its DNS record
   points to.
4. On plans with an optional badge, turn it off under Project configuration
   → General → Powered by Netlify badge before the first visit. Once each
   configured address serves the site over HTTPS,
   [check the deployment](#4-check-the-deployment) before sign-in. Check
   the overview and, for each app, its catalog page, start page, direct
   record link and callback. Repeat after any visibility change.
5. In the first deploy's log, Node comes from `.node-version` and pnpm from
   `packageManager` (through Corepack); nothing needs setting. Deploy previews
   of pull requests fail on purpose, as `netlify.toml` says; the owner may
   turn them off under Build & deploy → Branches and deploy contexts.

For a preview, enable branch deploys for the `preview` branch: its address is
`https://preview--<name>.netlify.app`.

If an app was opened with the badge on, its service worker may still
serve the added script after the badge is off. Change each affected
app's `apps/<id>/index.html` so its built HTML changes, rebuild and
publish. Wait for the update, close all app windows and reopen. Check
the worker's response and the scripts that run before signing in again.

An app without sign-in can give shared links to its public resources a
preview of the resource with an edge function: see
[public resource pages](public-pages.md).

#### An address on the owner's own domain

For a published origin such as `https://apps.example.org`, whose DNS the
owner manages at another provider than Netlify, walk the owner through this
order. It has worked; Netlify does not document that the certificate waits
for a published deploy, so keep the order rather than skipping a step.

1. Apply the [Netlify plan and visibility checks](#netlify-tested)
   before changing DNS. Set up the project as above with
   `configure-site --production https://apps.example.org`, keeping any
   optional badge off.
2. At the DNS provider, add a CNAME record from the subdomain (`apps`) to
   `<name>.netlify.app`. Check it with `dig +short CNAME apps.example.org`.
3. Let the first build publish: the overview with its empty state is
   enough. The project's deploys list shows it as published.
4. Add the domain under Domain management → Add a domain, as a domain the
   owner already has. Netlify checks the DNS record.
5. Wait for the certificate under Domain management → HTTPS. If it stays at
   "Waiting on DNS propagation" although the record resolves and a deploy is
   published, request it once more and wait again. Do not request it in a
   loop: Let's Encrypt limits failed authorizations per domain and then
   refuses further requests for a while.
6. Once the certificate is there, make sure HTTP redirects to HTTPS:
   `curl -s -o /dev/null -D - http://apps.example.org/` answers with a
   `Location` on `https://`. Through Netlify's API this is the project's
   `force_ssl`, which Netlify refuses with `422` while the certificate is
   missing.
7. [Check the deployment](#4-check-the-deployment) on the final HTTPS
   domain and any preview before signing in. Stop if either adds scripts.

### Cloudflare Pages

Pages with Git serves the generated site, including its headers and
rewrites, without a GitHub Actions workflow or a Cloudflare token in
GitHub. The apps talk directly to the Pod from the browser.

[Static requests are free and unlimited](https://developers.cloudflare.com/pages/functions/pricing/).
The [Free plan](https://developers.cloudflare.com/pages/platform/limits/)
includes 500 builds per month. Preview builds count too. The standard
setup needs no Pages Functions. If you add one, requests that invoke
it count towards the Workers quota.

[Cloudflare recommends Workers](https://developers.cloudflare.com/pages/)
for new sites in general. For an owner who prefers to deploy with
Wrangler, [Workers Static Assets](#cloudflare-workers-and-other-hosts)
can serve the same build.

For a Pages site built by GitHub Actions, choose
[Direct Upload](#direct-upload-from-github-actions). Switching from Direct
Upload to Git integration requires a new project. An existing
[Git-connected project](https://developers.cloudflare.com/pages/get-started/git-integration/)
stays linked to Git and can later accept uploads from GitHub Actions
without changing the hostname or app identities.

#### Connect one GitHub repository

The live test of record links used Direct Upload. Verify the first Git
build with the configured address (step 5) before sharing links.

1. Push `main` to the owner's GitHub repository. In **Workers & Pages →
   Create application**, continue to **Pages** and
   [import a Git repository](https://developers.cloudflare.com/pages/get-started/git-integration/).
   Give Cloudflare access only to that repository.
2. Choose production branch `main`, no framework preset and the repository
   root (leave the root directory blank). Set build command
   `pnpm run build-site` and output directory `site-dist`. The
   [build image](https://developers.cloudflare.com/pages/configuration/build-image/)
   reads Node from `.node-version`. Set `PNPM_VERSION` to the version number
   in the root `package.json`'s `packageManager` for Production and Preview.
3. **Save and Deploy**. If the site has no production address yet, this
   first build stops at the missing `site.production`. Read the assigned
   `<pages-host>` from the project, including any suffix Cloudflare added.
   The project name alone can give you the wrong identity.
4. Before pushing other branches, open **Settings → Build → Branch control**.
   Pages builds all other branches by default and previews are public.
   Set [preview branch control](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)
   to **None**, or **Custom branches** with only `preview` included for a
   fixed preview. In that case set `SEMPODS_SITE_PROFILE=preview` in the
   Preview environment only.
5. Follow [step 1](#1-choose-the-addresses-once) with
   `--production https://<pages-host>` (or the owner's verified domain) and,
   for that optional branch, `--preview https://preview.<pages-host>`.
   Check the local build, commit the configuration and push to `main`.
   For a fixed preview push the configured commit to `preview` too. Check
   the build log for both pinned versions and
   [verify the deployment](#4-check-the-deployment). Share the branch alias
   with reviewers. A commit URL moves the app to the configured origin.

Pages serves `<id>/callback.html` at `/<id>/callback` and reads the generated
`_redirects` and `_headers`. Without the top-level `404.html` it would serve
the overview for every unknown path. It reads at most 100 rules from
`_headers`; `build-site` writes up to nine shared by all apps, with `:app`
for the app's path, and two per app. It warns if trailing links may be
dropped and stops if the policy line exceeds the
[2,000-character limit](https://developers.cloudflare.com/pages/configuration/headers/#limits).
The builder enforces this line limit on every host. With four catalog
hashes (a multilingual site with listed apps), 30 more distinct hashes
fit. That covers **30 apps** with just their loaders, or **15 apps** if
each also has its own distinct startup script. Drafts count too. Identical
scripts share one hash. Count custom rules and spaces too.

#### Direct upload from GitHub Actions

This advanced option uploads the same `site-dist` with
[Wrangler](https://developers.cloudflare.com/pages/get-started/direct-upload/).
Keep the workflow and any extra host rules in the owner's repository.
The build already writes the framing and cache headers.

1. Add `wrangler` as a development dependency of the root, so the lockfile
   fixes its version. `pnpm install` then stops, because its packages
   `esbuild` and `workerd` have install scripts and dependencies run none
   without a decision. Their scripts only verify binaries that arrive as
   optional packages, so turn them off in `pnpm-workspace.yaml`:

   ```yaml
   allowBuilds:
     esbuild: false
     workerd: false
   ```

   Add `.wrangler/` to the root `.gitignore`. Wrangler keeps its local state
   and temporary files there.

2. Use the Pages project name for `wrangler pages deploy` in the workflow.
   The examples assume the production branch is `main`.
   - **Existing Git-connected project** — Keep the project, hostname and
     configured origins. Under [Settings → Build → Branch control](https://developers.cloudflare.com/pages/configuration/branch-build-controls/),
     turn off automatic production deployments, set preview branches to
     **None** and save. This avoids duplicate deployments when the workflow
     starts.
   - **New project** — Create a Pages Direct Upload project in the dashboard
     or use Wrangler. Check the production branch against the workflow.
     When an assistant creates a Pages project without `--force`, Wrangler
     4.174.0 can deploy the current folder to Workers at once instead. That
     would publish before the owner has agreed. If the owner chose Pages,
     the tested commands for that version are `pnpm exec wrangler login` and
     `pnpm exec wrangler pages project create <project> --production-branch main --compatibility-date 2026-09-01 --force`.
     Here `--force` selects Pages on creation only. Confirm the assigned
     `pages.dev` hostname before running `configure-site`. Use
     `https://preview.<pages-host>` for a fixed preview.
3. The owner creates an API token in the Cloudflare dashboard with the
   account permission Cloudflare Pages: Edit and nothing else, and stores it
   in the repository's GitHub Actions secrets as `CLOUDFLARE_API_TOKEN`,
   with the account ID from the dashboard as `CLOUDFLARE_ACCOUNT_ID`.
4. Write `.github/workflows/deploy.yml` with the project name. A push to
   `main` publishes production and a push to `preview` the fixed preview
   address. Without a preview address, leave `preview` out of `branches`.
   To deploy pull requests too, see [Previews per pull request](#previews-per-pull-request).

   ```yaml
   name: Deploy
   on:
     push:
       branches: [main, preview]
   permissions:
     contents: read
   concurrency:
     group: deploy-${{ github.ref_name }}
   jobs:
     deploy:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v7
           with:
             persist-credentials: false
         # Installs the pnpm version that packageManager pins.
         - uses: pnpm/action-setup@v6
         - uses: actions/setup-node@v7
           with:
             node-version-file: .node-version
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         - run: pnpm run build-site
           env:
             SEMPODS_SITE_PROFILE: ${{ github.ref_name == 'preview' && 'preview' || 'production' }}
         - uses: cloudflare/wrangler-action@v4
           with:
             apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
             accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
             packageManager: pnpm
             command: pages deploy site-dist --project-name=<project> --branch=${{ github.ref_name }}
   ```

   The action uses the installed `wrangler`. Pin the actions to commit SHAs
   if the repository does so for its other workflows.
5. Push the workflow to `main`. The first run publishes the overview; check
   it as "Check the deployment" describes before anyone signs in.

### Previews per pull request

> **Every preview of a pull request becomes a trusted client of the Pod.**
> The preview runs the pull request's code before anyone has reviewed it, at
> an address the Pod accepts, with the access people grant it when they sign
> in. Whoever can open such a pull request can read and change what that
> access reaches. Set this up only in a repository whose pull requests come
> from trusted people, never for pull requests from forks, and let previews
> use a test Pod or a test context, never real data. The Pod must allow-list
> the preview hosts: a Pod that admits only listed apps needs exactly these
> hosts on its list, which its operator decides. Explain this to the owner
> and wait for their decision before setting anything up.

Direct Upload was tested on a Pages branch alias with its own preview
identity. The full GitHub Actions workflow and retirement step below still
need testing.

Some hosts give each pull request a stable address of its own, such as
Cloudflare Pages' branch alias `https://pr-<n>.<pages-host>` for a deploy
to the branch `pr-<n>`, where `<pages-host>` is the address Pages assigned
to the project. For one build, `build-site` makes that address the preview
address without recording it in `apps.json`:

```sh
pnpm run build-site --preview-origin https://pr-12.<pages-host>
```

`SEMPODS_PREVIEW_ORIGIN=<origin>` in the build's environment does the same;
empty, it counts as unset. The build uses the preview profile: each app
signs in as `did:web:pr-12.<pages-host>:<id>` with its callback at that
address, and `did.json`, `client.json`, `app.jsonld`, `apps.jsonld`, the
overview and the app pages name it. No file of the repository changes, and
`_headers` asks search engines not to index the preview. The identity
reaches each app as Vite build values that start with `VITE_`: an app whose
`vite.config.ts` sets `envPrefix` keeps `VITE_` in it. The address must
be an HTTPS origin without a path or port; the command refuses it with
`--profile production`. Each pull request's preview is an identity of its
own, so people sign in and grant access again for each one. Retire both
parts when the pull request closes: the hosted preview, which stays online
until the host serves something else at its address, and the access
granted to it, which stays in the Pod until it is withdrawn there.
Addresses that change with every deploy, such as one per commit, still have
no working sign-in.

With Cloudflare Pages, extend the [direct upload from GitHub
Actions](#direct-upload-from-github-actions) once the owner has decided.
`<pages-host>` is the project's address without `https://`, such as
`journal.pages.dev`, or `journal-abc.pages.dev` when Cloudflare appended
characters to a taken name; `<project>` stays the project name for
`wrangler`.

1. The Pod's operator allows the hosts `pr-<n>.<pages-host>`, and no other
   address of `pages.dev`.
2. Replace `.github/workflows/deploy.yml` with this version. A pull request
   from this repository deploys to the branch `pr-<n>`; pull requests from
   forks and from Dependabot get no preview: their code is not reviewed,
   and GitHub gives their runs no secrets. Never switch the trigger to
   `pull_request_target`, which would give forks the secrets. When a pull
   request closes, the `retire` job deploys a page without any app to its
   branch: Pages keeps the latest deployment of each branch and cannot
   delete it, so that page takes the preview's place. A browser that kept
   an installable app runs it from its service worker, which would ignore
   the page; the page's `_redirects` therefore answers every
   `/<id>/sw.js`, also of an app the preview no longer has, with a service
   worker that removes the app, its caches included, and reloads it.
   A successful preview puts its stable link in the Actions run summary
   for the reviewer. The build sets the preview identity for this run
   without changing `apps.json`.

   ```yaml
   name: Deploy
   on:
     push:
       branches: [main, preview]
     pull_request:
       types: [opened, synchronize, reopened, closed]
     # Retires the preview of a closed pull request by hand.
     workflow_dispatch:
       inputs:
         pull_request:
           description: Number of the closed pull request
           required: true
           type: number
   permissions:
     contents: read
   concurrency:
     group: deploy-${{ github.event.pull_request.number || inputs.pull_request || github.ref_name }}
   env:
     BRANCH: ${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || github.event_name == 'workflow_dispatch' && format('pr-{0}', inputs.pull_request) || github.ref_name }}
   jobs:
     # Pull requests only when trusted people open them in this repository.
     deploy:
       env:
         SEMPODS_PREVIEW_ORIGIN: ${{ github.event_name == 'pull_request' && format('https://pr-{0}.<pages-host>', github.event.pull_request.number) || '' }}
       if: >-
         github.event_name == 'push' ||
         (github.event_name == 'pull_request' &&
         github.event.action != 'closed' &&
         github.event.pull_request.head.repo.full_name == github.repository &&
         github.event.pull_request.user.login != 'dependabot[bot]')
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v7
           with:
             persist-credentials: false
         # Installs the pnpm version that packageManager pins.
         - uses: pnpm/action-setup@v6
         - uses: actions/setup-node@v7
           with:
             node-version-file: .node-version
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         - run: pnpm run build-site
           env:
             SEMPODS_SITE_PROFILE: ${{ github.ref_name == 'main' && 'production' || 'preview' }}
         - uses: cloudflare/wrangler-action@v4
           with:
             apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
             accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
             packageManager: pnpm
             command: pages deploy site-dist --project-name=<project> --branch=${{ env.BRANCH }}
         - if: github.event_name == 'pull_request'
           run: echo "[Open preview]($SEMPODS_PREVIEW_ORIGIN/)" >> "$GITHUB_STEP_SUMMARY"
     retire:
       if: >-
         github.event_name == 'workflow_dispatch' ||
         (github.event_name == 'pull_request' &&
         github.event.action == 'closed' &&
         github.event.pull_request.head.repo.full_name == github.repository &&
         github.event.pull_request.user.login != 'dependabot[bot]')
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v7
           with:
             persist-credentials: false
         - uses: pnpm/action-setup@v6
         - uses: actions/setup-node@v7
           with:
             node-version-file: .node-version
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         # A page without script for every address of the preview, and at
         # every app's sw.js a service worker that removes the app a browser
         # keeps, so that browser shows the page too.
         - run: |
             mkdir closed
             printf '<!doctype html><title>Preview closed</title><p>This preview is closed.</p>\n' > closed/index.html
             printf '/:app/sw.js /retire-sw.js 200\n' > closed/_redirects
             printf '/*\n  X-Robots-Tag: noindex\n/:app/sw.js\n  Cache-Control: public, max-age=0, must-revalidate\n' > closed/_headers
             cat > closed/retire-sw.js <<'JS'
             self.addEventListener('install', () => self.skipWaiting());
             self.addEventListener('activate', (event) => {
               event.waitUntil((async () => {
                 await self.registration.unregister();
                 for (const key of await caches.keys()) await caches.delete(key);
                 for (const client of await self.clients.matchAll({ type: 'window' }))
                   client.navigate(client.url).catch(() => {});
               })());
             });
             JS
         - uses: cloudflare/wrangler-action@v4
           with:
             apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
             accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
             packageManager: pnpm
             command: pages deploy closed --project-name=<project> --branch=${{ env.BRANCH }}
   ```

3. Open a pull request. Its run publishes `https://pr-<n>.<pages-host>`;
   check it as "Check the deployment" describes, against a test context.
4. When it closes, check that `https://pr-<n>.<pages-host>/<id>/` shows
   "This preview is closed." and that `/<id>/sw.js` of an installable app
   returns the removing worker as JavaScript; a browser that kept the app
   shows the page a few seconds after its next visit. GitHub runs no
   workflow for a pull request with a merge conflict, so closing such a
   pull request retires nothing: run the workflow by hand under Actions →
   Deploy → Run workflow with the pull request's number. The branch's older deployments stay reachable
   at their commit addresses and move to the closed page; delete them in
   the Pages project's deployments if the owner wants them gone. The
   access granted to the preview stays in the Pod: the people who granted
   it, or the Pod's operator, withdraw it for
   `did:web:pr-<n>.<pages-host>:<id>`.

### Cloudflare Workers and other hosts

For [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/),
use the same static build. Install Wrangler as in [step 1 of Direct Upload](#direct-upload-from-github-actions)
and run `pnpm exec wrangler login`. Confirm the account's
[`workers.dev` subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)
in Cloudflare. Choose an unused Worker name for a new site. Put this
`wrangler.jsonc` at the repository root, replacing `my-apps` with that name.
No Worker script or SPA fallback is needed.

```json
{
  "name": "my-apps",
  "compatibility_date": "2026-09-01",
  "preview_urls": false,
  "assets": {
    "directory": "./site-dist",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "404-page"
  }
}
```

With `"preview_urls": false`, Cloudflare gives uploaded versions no
[public address of their own](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/).
By default an older version, including an app withdrawn since, can stay
reachable there.

For a first deployment at `https://<name>.<subdomain>.workers.dev`, use
that address in [step 1](#1-choose-the-addresses-once). Keep an existing
site's configured address. Run `pnpm run build-site` and inspect the output
locally with `pnpm exec wrangler dev --local`. Sign-in uses the configured
address. Once the owner has agreed to publish, run `pnpm exec wrangler deploy`
and confirm the printed address matches the build. [Check the deployment](#4-check-the-deployment)
there. The live test covered a stable `workers.dev` address and ran without
the `preview_urls` setting. Workers preview URLs still need a separate check.

A host without `_redirects` support, such as GitHub Pages, serves apps with
routes only. Resource addresses there show the not-found page. A host that
ignores `_headers` needs equivalent response headers generated on each
build. Without them the script and framing protections are missing.

### Secrets

The apps need no secret: their identity and callback are public. Keep hosting
and deployment credentials, such as a Netlify or Cloudflare token, in the
host's or CI's secret store. Everything a build puts into an app is public,
including `VITE_*` variables and values from `.env.local`; never put a token or
key there. See "Keep public configuration and credentials separate" in the
SDK's `deployment.md`.

## 4. Check the deployment

1. Once the owner has chosen to publish and the rollout has finished,
   check each address with the same revision and options as its build.
   Pick the matching pair each time. The build prepares `site-dist/`
   locally. If the site has a [framing exception](#script-policy-and-custom-headers),
   apply the same post-build step locally before `check-deployment`. It
   reads the final `site-dist/_headers` in file order. Every callback
   must still return `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
   Neither command publishes anything.

   ```sh
   pnpm run build-site
   pnpm run check-deployment

   pnpm run build-site --profile preview
   pnpm run check-deployment --profile preview

   pnpm run build-site --preview-origin https://pr-12.apps.example.org
   pnpm run check-deployment --preview-origin https://pr-12.apps.example.org
   ```

   Both commands also read `SEMPODS_SITE_PROFILE` and
   `SEMPODS_PREVIEW_ORIGIN`. The check makes anonymous GETs only to the
   selected site. It checks the overview, catalog, app pages including
   drafts, identities, public contracts, routes, framing and PWA caching.
   It uses dummy callback parameters and synthetic record links, checks
   unknown paths for 404 and never follows a redirect.

   Read the report with the owner. For `FAIL`, check the named path and
   suggested fix, then repeat. If a host login intervenes, leave access
   protection in the owner's hands. The check compares scripts in the
   returned markup and the response's Content Security Policy with the
   local build. It also checks the site-wide WebAssembly permission against
   the current `apps.json`. If either comparison is `UNVERIFIED`, rebuild
   for this address and retry. A `PASS` says what the server returned.
   Which scripts actually ran is a separate browser check.

   For a synthetic record link, a `404` with the correct app page leaves
   the resource `UNVERIFIED`. A generic error page fails. If a public-page
   function is present, [check its final response](public-pages.md) for a
   known public resource. For a static rewrite expect `200` even for the
   synthetic link.

2. In a fresh browser profile, check that each app opens. Inspect the
   scripts the browser loads and any CSP violations, especially on the
   callback. Try the catalog's language switch and sharing. The owner
   signs in to each editor, grants access only to a test context, saves a
   test record and reloads. For a reader, open it
   anonymously if public, or signed in with read access if private.
   Follow the contract links from its description and run its guide's check
   if it publishes one. For a resource, copy a test record's link into a
   fresh browser profile so a service worker cannot mask a redirect.
   After any sign-in and again after reload, check the exact path and query
   and that the same record opens in the intended context. Never ask for
   credentials or tokens. For an installable app, also have the owner
   check launch, sign-in and updates on an installed device.
3. On the preview address, verify the reader or editor with its own access
   against a test context.
4. In the host's and any CDN's settings, turn off or redact query strings and
   `Referer` headers in request logs, so callback queries are not kept.
5. If the Pod rejects the app before or at its consent screen, read
   `deployment.md` on Pods that require a DID document or an allow-list.
   Falling back to another identity is not a fix.

Record the published addresses, identities, what was checked and what was not
in each app's `NOTES.md`. A site published before its first app still has
an overview and an empty catalog. Record the address and domain steps in the first
app's notes when it is created.

Give the owner the app page link and one thing to try. State separately
what worked on the site and what still needs an installed device. Follow
[the one-time GitHub offer](setup.md#after-the-first-app-goes-online)
when the first app is live. A successful build or an entry in
`apps.jsonld` does not mean a marketplace has listed it.
