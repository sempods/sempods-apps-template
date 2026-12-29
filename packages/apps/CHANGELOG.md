# Changelog

Each release lists what changed and **upgrade notes** for the assistant that
applies it. The notes cover what an update cannot decide alone: owner files,
configuration choices and the SDK migration.

## 0.14.0

### Changes

- [Let visitors explore public collections](instructions/web-mcp.md) with
  their browser AI. One declaration supplies public source links and SDK
  bindings. Localised field meanings come from the existing contract (#268).

- [Check the startup colours](instructions/visual-check.md#check-the-startup-colours)
  with `pnpm run check:splash <id>`. It catches a flash of the wrong
  background between the HTML splash and the first SDK screen, including
  a saved appearance opposite to the device setting (#273).
- Site builds generate an enforced script policy for the catalog and apps,
  including previews. Each app preloads its entry and static imports.
  Installed apps refresh cached pages for their own changes and shared
  policy changes. Editing another app alone does not trigger an update
  notice. The browser theme colour resyncs when a late stylesheet loads
  (#279).
- Shared record links use the app directory as the rewrite target (#278).
  Cloudflare could redirect an explicit `index.html` target to the app's
  start page and lose the record identifier. Netlify uses the same rule.
- The [publishing guide](instructions/publish.md#cloudflare-pages) recommends
  Cloudflare Pages for new free deployments. It covers building from
  one GitHub repository, optional branch previews,
  Direct Upload and a tested [Workers Static Assets deployment](instructions/publish.md#cloudflare-workers-and-other-hosts).
- The [Netlify guide](instructions/publish.md#netlify-tested) explains which
  Free teams can disable the badge and when to choose another host (#277).
- New apps offer a [local demo](instructions/visual-check.md) with the
  app's own contract examples. Try the editor, reset the examples or test
  a failed read without a Pod, a host or a GitHub account (#281).
- [Check a deployment](instructions/publish.md#4-check-the-deployment)
  with `pnpm run check-deployment` after a production or preview rollout.
  The report flags broken links, changed scripts, identities and headers.
  It leaves browser and Pod checks to the owner (#280).

### Upgrade notes

- Updating leaves public reading tools off for apps without a declaration.
  Keep the owner's decision in `NOTES.md`. On request, check the installed
  SDK guide, add the matching optional reader and follow the
  [public reader guide](instructions/web-mcp.md). A visible invitation is
  a separate choice. Regenerate after changing sources or contract version.
  The starter groups `@sempods/web-mcp` with the other SDK packages for
  Dependabot version and security updates.

- `migrate` adds the optional `check:splash` script. It reuses the Chromium
  installation of `check:theme`. Existing apps keep their own startup code.
- Rebuild and publish the whole site together. Follow the
  [script policy and custom headers](instructions/publish.md#script-policy-and-custom-headers)
  guide before deploying. Remove stale CSP overrides, including framing-only
  rules. Import extra scripts from the app entry or mark reviewed inline
  startup code in `index.html` with `data-sempods-startup` (including earlier
  settings examples). Run `pnpm run check` to catch unmarked startup
  scripts before pushing. Preserve the generated PWA manifest transforms.
  A cached page can retain other apps' old hashes until its next update.
  The published entry and its imports run after `DOMContentLoaded`. Start
  directly or wait for that event only while `document.readyState === 'loading'`.
  Bundle workers as same-origin files. Blob workers stay blocked.
- WebAssembly is off by default. For each app that needs it, set
  `"wasm": true` in its `apps.json` entry and run `pnpm run regenerate`.
  This permits compilation across the entire site, including drafts and
  file workers. `check` and `build-site` warn about a built `.wasm` file
  in an app without the field. Set it to `false` if the file is unused.
  Only opted-in PWAs precache their local `.wasm` files, by default up to
  2 MiB each.
  The local demo needs no change. After the first opt-in or the last
  withdrawal, rebuild and publish the site and let every installed app
  update.
  Check delivered markup, browser execution and an installed app after
  closing and reopening all windows.
- Keep an existing compatible host and address. On Netlify, check
  production and previews separately for added scripts.
  If the badge was on, follow the [cached app steps](instructions/publish.md#netlify-tested)
  before signing in again. Turning it off can leave the script in cached HTML.
- Existing apps keep their own preview. For a new app run
  `pnpm run dev <id> --demo` and first open the printed link (for example
  `/notes?demo`). It bypasses a previous local preview's service worker.
  New apps use a separate port for `pnpm run preview`. To adopt the demo
  in an older app, adapt the skeleton's development entry, `src/demo/`,
  shared note components, Oxigraph dev dependency and Vite configuration
  together before trying the link.
- `migrate` adds `check-deployment` to the root scripts. Use the same
  revision and options for `build-site` and `check-deployment` so the
  script and policy checks can use the matching `site-dist/`. Apply any
  framing exceptions to the local build before checking. If a wildcard
  includes the sign-in callback, restore `X-Frame-Options: DENY` and
  `frame-ancestors 'none'` for that path after the wildcard. The generated
  `_headers` now sets `application/manifest+json` for PWA manifests.

Run the normal tooling update and finish `migrate`. Apps with resource
patterns need a new site build and deployment for the change to take effect.
Check for hand-written rewrites that overlap the generated rules, then
verify a shared record link in a fresh browser and after reload. Keep the
existing origins, identities and provider settings. No SDK change is needed.

## 0.13.0

### Changes

- The first prompt leads to an apps folder and a working preview with
  sample data. The starter gives examples in English and German. The
  assistant uses the owner's language and carries decisions between sessions.
- The [app workflow](instructions/app-workflow.md) covers editors, readers,
  dashboards and pages maintained through MCP. It separates browser access
  from backend requirements and checks the actual data model before changes.
- On resuming work the assistant checks for changes already merged on
  GitHub and offers compatible builder and SDK updates together (#263).
  `update --check` reads stable release metadata and caches successful
  results locally. A slow or unreachable registry stops the lookup without
  retries, including when pnpm delegates to npm. The first production app
  prompts one follow-up about GitHub proposals if that preference is still open.
- Nested installs, checks and registry queries reuse the pnpm that started
  the command when its JavaScript entry point is available. This avoids
  switching package managers midway through setup on computers with
  multiple pnpm versions.
- The skills' frontmatter is valid YAML again, so hosts that parse it
  strictly load the `update` skill (#259). A tooling test checks every
  shipped and starter skill.
- The manifest's `background_color` takes the theme's light primary instead
  of its light background (#247). Android draws the installed app's launch
  screen in this one colour before the page loads, in both modes; the light
  background flashed white before a dark page. The primary, also the square
  of the generated monogram, runs into the icon and sits between a light
  and a dark page. An app without a readable theme keeps the plain light
  background.
- The appearance example (`src/examples/Preferences.tsx`) now gives the
  `index.html` script that shows a stored light or dark choice on the static
  splash (#247). Only the Settings dialog example had it, so an app with the
  choice in its menu started in the system's mode and switched when its
  module loaded.

SDK and UI kit 0.11.0 (#269):

- New repositories use 0.11.0 of `@sempods/client-sdk`, `@sempods/app-sdk`
  and `@sempods/app-ui`, and the tooling accepts `^0.11.0` as its peer.
- In **Pods & sharing**, **Remove from this device** signs a Pod out and
  forgets it in one step. **Sign out on this device** appears only where an
  app passes `signOut` to `AppAccess`; the skeleton keeps the default. The
  sharing action reads **Change sharing …** / **Freigaben ändern …**.
- The guides point an app that lists its Pods in a panel of its own to the
  SDK's `usePodActions`, and an app with `firstSignIn: 'silent'` to
  `signOut`.
- A focused field stays clear of a plain `ResourceEditor`'s or a
  `ScreenDialogFooter`'s actions when they wrap to two rows.
- `check:theme` asks the browser for the marker the kit's stylesheet sets on
  the root, `--sempods-app-ui-loaded: 1`, to tell a kit app from one on its
  own design system, instead of searching the built rules.

### Upgrade notes

Run the normal tooling update and finish `migrate`. Keep the owner sections,
setup record and GitHub preference intact. Check any local instructions
that link to sections now in [data](instructions/data.md),
[screens](instructions/screens.md), [listing](instructions/listing.md) or
[SDK updates](skills/update/SKILL.md#update-the-sdk). Preserve the new
ignore rule for `.sempods-update-check.json`. Existing apps, their records
and notes need no rewrite. On the next change summarize the current state at
the top of the app's notes.

After `migrate`, `check` reports the SDK as outside the supported range.
Run `pnpm run sdk-update 0.11.0`, then read the SDK's `migration.md`, “From
0.10.0 to 0.11.0”, in `node_modules/@sempods/app-sdk/docs/`. An app moves by
version number. Its code changes only where it uses what that section
names; decide these per app, the migration rewrites none of them:

- Tests that find the sharing action by **Change sharing** or **Freigabe
  ändern** use **Change sharing …** or **Freigaben ändern …**.
- Tests or app guides that sign a Pod out in **Pods & sharing** use
  **Remove from this device**.
- An app with `firstSignIn: 'silent'` passes `signOut` to `AppAccess`;
  otherwise a removed Pod signs in again on the next visit.
- A panel of the app's own that rebuilds each Pod's actions from `useApp()`
  and `useAppState()` takes them from `usePodActions` (“Pod actions in an
  own panel” in `react-authoring.md`) when next changing the app.
- An own `scroll-padding-bottom` or footer-height rule that kept a focused
  field clear of a plain editor's or `ScreenDialogFooter`'s actions goes.

Run `pnpm run check --standalone all`. On a test Pod, open **Pods &
sharing**, try **Change sharing …**, then **Remove from this device**, and
reload: the Pod stays signed out and removed.

`regenerate` writes the new `background_color` into each PWA's generated
configuration. Check each app-owned `vite.config.ts` that replaces the
`VitePWA` entry: a manifest member taken from `pwa.manifest.background_color`
now gets the primary, so set the intended colour explicitly and keep the
owner's choice. Installed apps adopt the colour after the browser's next
manifest check.

An app that offers light or dark from its menu, wired from
`src/examples/Preferences.tsx` without the Settings dialog, has no splash
script yet: add the one from step 4 of the example's first lines to its
`index.html`, with the app's ID in the storage key, and check a reload with
the system in the opposite mode.

## 0.12.0

### Changes

SDK and UI kit 0.10.0 (#238):

- New repositories use 0.10.0 of `@sempods/client-sdk`, `@sempods/app-sdk`
  and `@sempods/app-ui`, and the tooling accepts `^0.10.0` as its peer.
- The overview and the new-note dialog name a note's source with the kit's
  `SourceBadge` and the SDK's `useContextSources`, which names sources
  without taking over the context chooser. The skeleton's own
  `src/SourceBadge.tsx` is gone. **Save in** wraps a long name.
- The editors in a `ScreenDialog` (notes, the log and list examples) use
  `presentation="plain"`: their actions are the dialog's footer and stay at
  its bottom edge while the fields scroll. A save conflict opens the SDK's
  compact review before the fields, with **Use the pod's version** as a
  third action.
- The app workflow names the SDK's new building blocks where they help:
  repeating transient read failures, keyed Pod loads, refresh on return,
  the feed and area-filter recipes, `PhotoViewer` with `nav.state`,
  Markdown excerpts, a `MarkdownField` that fills the dialog,
  `ScreenDialogFooter`, the memory Pod for demo modes and tests, and the
  router's browser support.

An assistant can maintain records through MCP while the app only reads.
Apps can publish a maintenance guide, SHACL shapes and synthetic examples
from their description. `check:content` checks an anonymous public context
or a Turtle or SPARQL Results JSON export. It reports how many distinct
focus nodes matched the shapes (#235).

Every app has a data contract in `apps/<id>/data/`: SHACL shapes,
synthetic examples and a short guidance for other builders (#234).

- `pnpm run check` requires the three files for every app and validates
  the examples against the shapes. It reports a problem with the shape's
  and property's `sh:name` in the owner's language and in plain words, such
  as “Titel is missing”, rather than a SHACL constraint IRI;
  `check:content` does so with `--language de` or `en`.
- The shapes graph says which shapes the app reads and writes with
  `<../> apps:readsShape` and `apps:writesShape`, two terms of the new
  sempods apps vocabulary `https://apps.sempods.org/ns#`. The package ships
  it as `vocabulary/ns.ttl` with its stability rules. `check` also asks for
  a version (`<> owl:versionInfo`), a name in every language the app is
  shown in, and that each targeted shape is used or marked
  `sh:deactivated true`.
- `build-site` publishes the files of every app under `/<id>/data/`. Its
  `app.jsonld` links them as before through a PROF profile, which now
  carries the contract's version, and names the shapes the app reads and
  writes by their published IRIs. The app's page lists the data the app
  uses by name, whether it reads or writes it, and links the files.
- `"publishDataContract"` in `app.json` is gone; `check` asks to remove it.
- New apps ship a contract for their notes and `src/contract.test.ts`,
  which compares every `fields()` definition outside `src/examples/` with
  the shape for the same `rdf:type` through the new export
  `@sempods/apps/data-contract`: a SHACL engine validates sample records
  as `fields()` writes them, and records that break a field's promise
  (a missing required value, rejected empty text, a second value) must
  fail. Multi-valued properties written as JSON-LD are listed, not
  checked. A `.tsx` file that defines `fields()`
  fails the test: definitions live in modules without React.
- The app workflow adds the steps “Describe the data contract” and “Build
  an existing app differently”, the rules for compatible and breaking
  changes, and which documents are in English.

New apps open on notes from all readable contexts of the active Pod. One
row can have several sources. Opening a note edits the chosen source. The
new-note dialog saves to the sole writable context or offers **Save in**
with the last destination used on this Pod. The overview marks read-only
sources and lets the person retry a failed context separately (#236).
New apps declare `items/:id` for their detail links. `build-site` writes
the corresponding rule in `_redirects` for the static host.

The site catalog and its not-found page use the sempods three-box mark in
the browser tab and header. The SVG adapts to light and dark appearance (#216).

`build-site` publishes a site before the first app instead of stopping: the
overview at `/` says that apps will appear soon, in English and German by the
visitor's browser language unless the catalog names its languages, beside
`404.html`, `_headers` and an `apps.jsonld` with no entries. A host can be
connected right after `configure-site`, and its first build succeeds.

The publish guide connects a Netlify project right after `configure-site`
and adds the order for an address on the owner's own domain with DNS at
another provider: CNAME, first published deploy, badge off, domain in
Netlify, certificate, HTTPS redirect, then sign-in.

When a row of the list example leaves after a confirmed write, its focus
skips checkboxes whose own tick is still saving. With no usable checkbox
left, the row takes the focus back in its new group; the app workflow
says so. The self-test ticks two rows at once and confirms only the
focused one (#208).

`check --standalone` carries the patch files that `patchedDependencies` in
`pnpm-workspace.yaml` names into each app's temporary copy, wherever they
lie in the repository, so its install no longer fails with
`ERR_PNPM_PATCH_NOT_FOUND`. A patch file that is missing or outside the
repository is named before the install (#222).

A lint rule for all apps can live in one root file that each app's
`.oxlintrc.json` extends. `check --standalone` copies the files an app's
lint config extends, also through further `extends`, into the app's
temporary copy at the same relative paths, so the rule applies there as in
the workspace. The app sits at `apps/<id>` in that copy. An extended file
that is missing or outside the repository is named before the install. The
app workflow describes the pattern (#218).

`pnpm-workspace.yaml` overrides `glob` to 14.0.9 for `workbox-build` only.
The PWA build no longer pulls the deprecated glob 11 and minimatch 10, and
Dependabot no longer reports their advisories (GHSA-3g3m-2fjr-6pw4,
GHSA-g3hv-75wg-m249). The service worker precaches the same files (#15).

The app workflow shows how to write an app's listing: a summary, a detail
paragraph and a screenshot's alt text for one app, in words its users know,
with storage or privacy claims only as the app provides them (#227).

`regenerate` stops when an app's theme lacks `--background`, `--foreground`
or `--primary`, or writes one of them in another form than
`light-dark(#light, #dark)` or a single six-digit hex colour. Before, it fell back to the sage colours without
a word. It names the theme file and the role, regenerates the other apps and
leaves that app's generated files as they are; `migrate` notes the same.
Without an imported theme file the plain colours still apply. `check` names
these roles too, and a missing `--primary-foreground` while the app has no
`icon.svg` of its own. The colour instructions list the four roles (#213).

The publish guide's Cloudflare Pages section names the `allowBuilds` entries
that let `pnpm install` pass with `wrangler` as a development dependency:
`esbuild` and `workerd` set to `false` (#214).

The generated `_headers` keeps other sites from framing any page, with
`X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors
'none'`, and serves each app's `sw.js` and `manifest.webmanifest` with
`Cache-Control: public, max-age=0, must-revalidate`, so an installed app sees
a new deploy on Netlify and Cloudflare Pages. The publish guide names both
as host requirements, checks them in "Check the deployment" and says where
own header rules go. Its Cloudflare Pages section adds a direct-upload
recipe: a GitHub Actions workflow that runs `build-site` and deploys
`site-dist` with `wrangler pages deploy`, production from `main` and the
fixed preview address from `preview`, with an API token limited to
Cloudflare Pages: Edit (#212).

Each app has a page in the catalog, `/apps/<id>/`, to share: its name,
description, detail text, screenshots, facts, installation help, the launch
action and a Share button that opens the device's share sheet or copies the
address. Its head names the page as canonical and gives link previews Open
Graph and summary-card tags in the catalog's first language, with the first
wide screenshot or the icon as image. The page lies outside the app's scope;
the launch address and identity stay. The overview's rows lead to these
pages instead of the in-page detail view, and an old `/#<id>` link goes on
to the page.

`app.json` takes `screenshots` with `src` below the app's `public/`,
`sizes`, `type`, `form_factor` (`narrow` or `wide`), `label` and
`label_localized`. `check` and `build-site` refuse a file cut short,
compare each file's format and pixel size with its entry and apply Chrome's
limits for its install dialog.
The manifest lists them below the app's path with one label, the service
worker leaves them out of its precache, and `app.jsonld` and `apps.jsonld`
describe them as `ImageObject`s with a caption per language, beside
`mainEntityOfPage`, the app's page. Their `name`, `description` and detail
texts carry every translation in `app.json`, also beyond the languages the
app is shown in, and `inLanguage` still names those. An app shown in one
language may have a detail text in the other. The app workflow shows how to
capture screenshots from the visual check; the publish guide says where they
and the app's page appear, and what a store reads (#220).

An app opened on another origin than its callback's, such as a host's
default address (`<project>.pages.dev`, `<site>.netlify.app`) or a
per-deploy address serving the same build, moves to the callback's origin
with the same path, query and fragment. Before, it stopped with "Session
storage could not be opened". New apps call `moveToCallbackOrigin` from
`@sempods/apps/callback-origin` first in `src/main.tsx`. In local
development and on the fixed preview address nothing changes. The publish
guide says why a build works on one origin only (#215).

An app's entry in `apps.json` takes an optional `listing`: `published`, the
default, `draft` or `draft-listed`; `check` names the three for any other
value. A `draft` stays off the overview and out of `apps.jsonld`, while its
page `/apps/<id>/` is built for review by direct link and `build-site`
prints its address. A `draft-listed` app stays on the overview and in
`apps.jsonld`, labelled „Entwurf“ or “Draft” on its row and its page. Both
have `"creativeWorkStatus": "Draft"` in `app.jsonld` and in their card, and
their page asks search engines not to index it; the app's launch address,
identity, `client.json`, `did.json` and sign-in stay. The overview names
`/` as canonical and the catalog's description as its own, in the catalog's
first language, gives link previews Open Graph and a summary card with the
catalog's name and description, without an image, and embeds a
`CollectionPage` whose main entity is the list of `apps.jsonld`; each app's
page embeds a `WebPage` whose main entity is the app, from its
`app.jsonld`. Markup in catalog or app texts cannot end the script.
`_headers` links the overview to `/apps.jsonld` and each app's page and
start page to its `app.jsonld` with a `Link` header, which JSON-LD
processors follow. The headers every app gets alike, for `app.jsonld`, the
data contract, `sw.js` and `manifest.webmanifest`, have one rule each for
all apps, with the placeholder `:app`, so `_headers` stays within the 100
rules Cloudflare Pages reads up to about 45 apps instead of 16;
`build-site` warns beyond them. The publish guide shows how to keep an app
as a draft and that a draft is not private (#226).

A new instruction, public resource pages, shows how an app without sign-in
gives a shared link to one of its resources, such as `/<id>/stories/<slug>`,
the resource's title, description, image and canonical address in the first
HTML, for link previews and search engines. A Netlify edge function adds the
head to the generated page and keeps its body and headers; the app sets the
same head when it shows a resource in the browser. `public-page.ts` beside
the instructions holds both parts and escapes every value, also in optional
JSON-LD. A missing resource answers `404`, a failing Pod the plain page,
nothing is cached, and the preview address gets `noindex`. The app's own
description and page stay apart. The app workflow and the publish guide link
to it (#219).

Apps on a design system of their own (#213, #217):

- A theme role the tooling reads may be a single six-digit hex colour,
  `--primary: #1957ed`, for the same colour in light and dark mode; a theme
  for light mode only no longer repeats each colour in `light-dark()`.
  `regenerate`, `icon`, `check` and the generated page, manifest and splash
  read it. Other notations, and a role declared more than once on `:root`,
  stop `regenerate` with the theme file and the role; the roles may sit in
  a cascade layer. The colour workflow names the four roles in one table and says
  to pin `color-scheme: light` in a light-only theme.
- `pnpm run new-app <id> --ui none` creates the app's frame from native
  elements and a `<dialog>` of the app's own, without the kit's components,
  `src/examples/`, `lucide-react` and the kit's stylesheet. Its
  `src/index.css` maps the SDK's `--sempods-*` tokens from the theme for
  the owner to point at the design system's tokens. The app keeps the
  router and `I18nProvider` from `@sempods/app-ui`. `check:theme` builds every
  app and skips one whose build does not carry the kit's stylesheet, also
  when named, and says why.
- `themes/<name>.css` at the repository root offers a repository's own theme
  to `new-app --theme <name>`, beside the skeleton's; the new app gets a copy.
  A skeleton theme's name keeps choosing the skeleton's theme. `check`
  reports such a clash, a name the import line cannot name and every role a
  repository theme lacks, `--primary-foreground` included.
- The app workflow's "Own design system" says when to use both, lists the
  `--sempods-*` tokens to map and where the installed packages define them,
  and covers the light-only case and the icon.

`build-site --preview-origin <origin>`, or `SEMPODS_PREVIEW_ORIGIN` in the
build's environment, builds the preview profile for an address that
`apps.json` does not record, such as one per pull request. The apps sign in
as `did:web:<host>:<id>` with the callback, `did.json` and `client.json` at
that address, and `app.jsonld`, `apps.jsonld`, the overview and the app
pages name it; no file of the repository changes. `build-site` builds such
a preview in the Vite mode `sempods-preview-origin` and passes the identity
as the build values `VITE_SEMPODS_CLIENT_ID` and
`VITE_SEMPODS_REDIRECT_URI`; the generated `src/sempods.generated.ts` reads
them in that mode only, so every app's generated configuration changes once
and `migrate` regenerates it. Without the values, an app built in that mode
does not start. It refuses an origin
with a path or port, one the SDK does not accept, the published origin and
the production profile. Every preview build's
`_headers` now asks search engines not to index the site with
`X-Robots-Tag: noindex`. The publish guide adds a recipe for previews per
pull request, with Cloudflare Pages branch aliases `pr-<n>` from GitHub
Actions as its example, led by the warning that each such preview of
unreviewed code becomes a trusted client of the Pod. Its workflow replaces
a closed pull request's preview with a page without any app and, at every
app's `sw.js`, a service worker that removes an installable app a browser
keeps; it can also be run by hand for a pull request closed with a merge
conflict. The guide says how to withdraw what the preview was granted
(#211).

### Upgrade notes

After `migrate`, `check` reports the SDK as outside the supported range.
Run `pnpm run sdk-update 0.10.0`, then read the SDK's `migration.md`, “From
0.9.0 to 0.10.0”, in `node_modules/@sempods/app-sdk/docs/`. An app moves by
version number. Its code changes only where it uses what that section
names; decide these per app, the migration rewrites none of them:

- Typed test doubles of the router's `Nav` add `state`.
- A `nav.go` to the shown place, meant to stay there, goes.
- An app with complete own `UiMessages` or its own gate adds
  `controls.wrongAddress`.
- A native checkbox or radio in an SDK surface stays the direct child of
  its label.
- Own footer, divider or gutter rules for a plain editor in a
  `ScreenDialog`, and the workarounds the guide lists, go.
- End-to-end tests that wait for the alert “The pod has changed” or select
  `section[aria-label]` wait for the review region by its heading or
  `[data-sempods-ui="review"]`.

Run `pnpm run check --standalone all`. On a test Pod, try a save conflict
with the compact review and Back and Forward between screens. The guide's
other steps (`retry`, keyed loads, removing own reloads after a grant
change) only simplify app code; offer them when next changing the app, as
`presentation="plain"` for an editor in a `ScreenDialog`.

After the next deploy to Netlify or Cloudflare Pages, no other site can
frame the published pages. If one did, such as an intranet page, the frame
stays empty; the SDK does not support sign-in inside it. A repository that
appends its own copies of these headers to `site-dist/_headers`, or sets
them for the same paths in `netlify.toml`, removes them, so each header is
set once.

Offer each published app the move to its callback's origin, as new apps
have it. In the app's `src/main.tsx`, import `moveToCallbackOrigin` from
`@sempods/apps/callback-origin` and `runtimeOptions` from
`./sempods.generated.ts`, move the file's other statements into
`function start() { … }`, and call first:

```ts
if (!moveToCallbackOrigin(runtimeOptions)) start();
```

The skeleton's `src/main.tsx` shows the result. An app that already
forwards to its callback's origin in `src/main.tsx` can replace its own code
with this call.

A repository that patched `@sempods/apps` so that its standalone copies get
the workspace's patch files removes that patch and its
`patchedDependencies` entry: `check --standalone` now copies them.

A repository that runs a root lint config against its apps in a separate
script and CI step, because `check --standalone` could not reach a file an
app's `.oxlintrc.json` extends, can let each app's config extend it instead
and drop the script and the step. Ask the owner first.

If `regenerate`, `migrate` or `check` names a theme role, fix it in the
named theme file as the [colour instructions](instructions/colours.md#roles-the-tooling-reads)
say, then run `pnpm run regenerate`. A role the theme declares more than
once on `:root`, such as a fallback before `light-dark()`, is named too:
keep the declaration the app uses and remove the others. A theme for light
mode only writes each role as one six-digit hex colour, as in
`--primary: #1957ed`, and sets `color-scheme: light` in its `:root`.
Without an `icon.svg`, also run `pnpm run icon <id>` after adding
`--primary-foreground`.

An app that uses `src/examples/SourceBadge.tsx` from 0.11.0 keeps working.
When next changing it, replace `useSources` with `useContextSources` and the
badge with the kit's `SourceBadge`, then remove the file. A tint of the
app's own goes into `--source-tint-0` to `--source-tint-7` in its theme;
run `pnpm run check:theme <id>`. Keep `ContextSwitch` only where the app
works in a selected context.

`check` now fails for every app without a data contract. For each app,
following “Describe the data contract” in the
[app workflow](instructions/data.md#describe-the-data-contract) and
starting from the files in `node_modules/@sempods/apps/skeleton/app/data/`:

1. Write `apps/<id>/data/shapes.ttl` for the data the app stores today,
   from its `fields()` definitions, the JSON-LD it writes and the
   Vocabulary section of its `NOTES.md`. Name every shape in each language
   the app is shown in, add `<> owl:versionInfo "1.0.0"` and
   `<../> apps:readsShape` or `apps:writesShape` for each shape it uses. An
   app that shows resources of any kind, such as an explorer, describes in
   one open shape what it reads of a resource and targets what it reads,
   for example with `sh:targetSubjectsOf schema:name`. Keep a planned model
   in `NOTES.md`; a shape for it gets `sh:deactivated true`.
2. Write `data/examples.ttl` with synthetic records only and
   `data/guidance.md` in the skeleton's outline. Where the deployed data
   differs from the shapes, the guidance's migration section maps it.
3. Move `fields()` definitions out of components into modules without
   React, as the skeleton's `src/note.ts`, and copy the skeleton's
   `src/contract.test.ts` into the app's `src/`.
4. Remove `"publishDataContract"` from `app.json` if a prerelease added it.
   An assistant-maintained reader also records its writer under Data in
   `NOTES.md`, as the [reader workflow](instructions/assistant-maintained.md)
   says; moving existing literal statuses to named IRIs needs an agreed
   mapping for records, readers and writers.
5. Run `pnpm run check`: it validates the contract and runs the app's tests,
   which compare its fields with the shapes. Then rebuild the site and
   open `/apps/<id>/` to see the data it names and `/<id>/app.jsonld` for
   `apps:readsShape` and `apps:writesShape`.

If `pnpm-workspace.yaml` already has an `overrides` map of the owner's, the
migration lists the file as a manual case. Add `'workbox-build>glob'` to that
map; the file keeps a single `overrides` key.

When next changing an app that opens with a context chooser, ask whether the
owner wants all shared entries together. Keep a header switch for separate
lists or a fixed context for a dedicated app. If the owner chooses the
overview, update the app in these steps.

1. Use `node_modules/@sempods/apps/skeleton/app/src/` as the reference.
   Bring `OverviewScreen.tsx`, `NewNote.tsx`, `note.ts` and
   `NoteEditor.tsx` into the app's `src/`. Adapt the fields, form and
   editor to its existing vocabulary. Merge the overview's English and German
   labels from `texts.ts` into the app's messages. The overview names
   sources with the kit's `SourceBadge`; replace an app's own badge as the
   note above describes.
2. In `App.tsx`, set `contextSelection="on-demand"` on `SempodsProvider`
   and `podView="selected"` on `AppAccess`. Read `activeId` and `pod` from
   `useAppState()`. In the frame, replace the old screen's `TargetScreen`
   and its sibling `AccessNotice` with
   `{pod && <OverviewScreen key={activeId} nav={nav} />}`.
3. Add `items/:id` to the app's `resources` in the root `apps.json`,
   alongside its existing patterns. For a custom item address, use its
   pattern in both `apps.json` and `src/places.ts` and preserve the source
   context in the URL. Run `pnpm run regenerate` and `pnpm run check` from
   the repository root. Open a detail link directly and verify that an edit
   updates its source context.

Rebuild the site to publish the default icon. To keep an existing custom
catalog icon, place it at `favicon.svg` beside `apps.json`. Remove any
post-build favicon injection once the generated icon is in use.

A site whose host builds were paused, or replaced by a placeholder deploy,
because `build-site` stopped without apps can build again: resume the
builds and remove the placeholder.

An app with a copy of the list example's `useTicks` adds
`:not([aria-readonly="true"])` to the checkbox selector of its focus search
after a confirmed write, as `src/examples/ListScreen.tsx` in the skeleton
does, so the focus skips a box that is still saving. Check it by keyboard:
tick two rows, focus the first and let only its write complete; the focus
does not land on the second row's box.

After the next `build-site`, the overview's rows open each app's page at
`/apps/<id>/` instead of the detail view on the overview, and old `/#<id>`
links lead there; nothing else changes for an app. Offer the owner
screenshots for each app as the [app workflow](instructions/listing.md#add-screenshots)
describes: they appear in Chrome's install dialog, on the app's page, in
its link previews and in a store.

## 0.11.0

### Changes

Shared login appearance (sempods/sempods-apps-template#169):

- New apps use sage, outlined main actions and text secondary actions across
  the app and SDK surfaces. Sage, fresh (petrol) and warm (terracotta) are
  the recommended light/dark palettes; calm, playful and other action
  variants remain available (sempods/sempods-apps-template#173).
- Production builds keep native `light-dark()` (`build.cssTarget: 'esnext'`),
  so an explicit appearance choice overrides the system preference.
- HTML theme-colour placeholders resolve from the app's light/dark background
  at build time. `followBrowserTheme()` from `@sempods/apps/browser-theme`,
  called in `src/main.tsx`, synchronizes marked meta elements with the actual
  CSS background at runtime, including system appearance changes. The
  Preferences example calls its `syncBrowserTheme()` after an explicit choice.
- Generated `app.localized` supplies names and descriptions in EN/DE from
  `app.json`, falling back to the source text. The skeleton uses the SDK's shown
  language for its header and AppAccess identity; the login icon takes the SDK's
  size instead of the small header size.
- The combined Pod chooser and centred login come from SDK 0.9.0
  (sempods/sempods-typescript#313).

App descriptions (sempods/sempods-apps-template#46, step 1):

- Each app describes itself in its own file, `apps/<id>/app.json`, with the
  field names of a web app manifest: `lang` (the language of its texts),
  `name`, an optional `short_name`, `description` and `categories`, and
  translations as `name_localized`, `short_name_localized` and
  `description_localized`. An optional detail text in Markdown goes into
  `details.md` and `details.<lang>.md` beside it.
- `apps.json` has `schemaVersion: 2`. Its entries keep how an app runs (ID,
  language, path, port, PWA, routes, resources) and no longer hold `title`
  or `description`. An optional `catalog` names the site for its overview:
  `lang`, `name`, `description`, their translations, a `publisher` WebID and
  a `theme` for the overview.
- `new-app` writes `app.json` and takes `--text-language de|en`, the language
  of `--title` and `--description`; `regenerate`, `icon`, `dev`,
  `configure-site` and `build-site` read the name and description from
  `app.json`. The generated configuration keeps its shape (`app.title`,
  `app.description`), so app code is unchanged.
- `check` reports a description missing in a language the app is shown in,
  texts in a language the app is not shown in, a detail text missing for one
  of its languages, and detail texts with raw HTML, a level-1 heading, a link
  other than `https://`, an image from outside the app's path or more than
  16 KB. Names need no translation.
- `migrate` moves each app's title and description from a schema 1
  `apps.json` into a new `app.json` and raises the schema version.

The installed app (sempods/sempods-apps-template#46, step 2):

- A PWA's web app manifest takes `name`, `short_name`, `description`, their
  translations (`*_localized`, shown by Chrome and Edge 148 and later) and
  `categories` from `app.json`. Its `lang` is the language of those texts,
  also for an app that follows the browser's language, which named none
  before.
- The manifest's `background_color` takes the app's light background;
  `theme_color` takes its light primary as an installed-app brand colour,
  replacing the fixed white values in 0.10.x. Where an installed browser
  uses `theme_color` for system bars, the primary applies in both modes:
  sage gives green and warm gives terracotta even beside a light page.
  This deliberately favours a stable brand colour over matching the page
  in light mode; it does not guarantee a dark bar or control of Android/iOS
  system UI. Running-page meta colours follow the resolved background
  separately (sempods/sempods-apps-template#173).
- Every PWA has a maskable icon, `public/icon-maskable-512.png`, which a
  launcher cuts into its own shape; the monogram fills the whole square with
  the letter inside the safe zone. `new-app` and `icon` draw it.
- An owner's icon of their own goes into `apps/<id>/icon.svg` (square, at
  most 64 KB). `icon` then draws `favicon.svg`, the PNG icons and the
  maskable one from it in the tooling's browser, on the theme's background
  for the maskable one. `check` reports an `icon.svg` that is not square or
  not drawn yet, and a PWA's missing PNG icon.
- `migrate` draws the maskable icon of an app that shows the tooling's
  monogram, and notes each app with an icon of its own.

Icon generation and installed updates (sempods/sempods-apps-template#171):

- Generic and maskable manifest icons have separate purposes. The generated
  page head links an opaque 180 px Apple touch icon, preserving owner links.
  An optional `icon-maskable.svg` supplies launcher-specific composition;
  the main SVG still supplies the favicon, header, login and app splash.
- `icon` always draws from the original SVG or monogram, with no added
  padding. Custom rasterization fixes light mode and pixel scale. Its
  `.sempods-icon.json` record lets `check` detect changed inputs or outputs.
- Builds emit launcher files under `sempods-icons/` with content digests in
  their names. Unchanged artwork retains its URL; changed artwork updates
  the manifest URLs without changing app identity. `icon` refreshes generated
  configuration too. Direct builds reject stale digests; dev serves the same
  paths, and the worker precaches the emitted assets.

Published descriptions (sempods/sempods-apps-template#46, step 3):

- `build-site` publishes per app `app.jsonld`, its schema.org
  `WebApplication` description with the texts per language, the detail
  texts as Markdown, categories, icon, publisher and identifiers;
  `client.json`, its Client ID Metadata Document (published only; sign-in
  still uses `did:web`); and `build.json`, every published file with its
  SHA-256 digest. At the site root it writes the catalog `apps.jsonld` and
  `_headers`, which lets any origin read the descriptions on Netlify and
  Cloudflare Pages.
- Every page links its description, `<link rel="alternate"
  type="application/ld+json">`, through the generated `pageTitle` plugin;
  the overview links `apps.jsonld`.
- `build-site` checks that the descriptions, the client document, `did.json`
  and the built web app manifest name the app the same way, and stops when
  an app's texts miss a language it is shown in or its names make
  `client.json` larger than 5,000 bytes. An app's own `app.jsonld`,
  `client.json`, `build.json` or `_headers` in `public/` is not published.

The overview (sempods/sempods-apps-template#46, step 4):

- The site's overview at `/` is a compact app launcher: the catalog's name
  and description above a list in the order of `apps.json`. Each row shows
  the app's icon, name and short description. The name/icon and "Open"
  launch the app in a new tab; the page and accessible link names announce
  that behavior. One of the skeleton's themes supplies light and dark
  colours, `sage` unless `catalog.theme` names another; the apps keep their
  own icons.
- A separate "Details" link opens `/#<id>`: the text from `details.md`,
  categories, languages, the catalog's publisher and "Open". For PWAs,
  installation help expands on request. Detail links and installation help
  work without script. App count never changes the list's order or layout
  into category groups. This follows the owner's accepted design of
  2026-11-13.
- The page holds every text in each of the catalog's languages, or without
  a catalog in each language the apps are shown in. Without script it shows
  the first; a few lines of script pick the visitor's language and offer a
  switch, which the page remembers. An app's texts stay in its own language
  where it has no translation. The not-found page has the same look.
- `build-site` renders detail texts with micromark, a new dependency of the
  tooling, which leaves out raw HTML and unsafe links.
- `pnpm run dev` without an ID lists every app with its name and
  development address instead of failing.

SDK 0.9.0 and the shared Context chooser (sempods/sempods-apps-template#155):

- The starter installs SDK 0.9.0 for all three SDK packages, and the tooling
  accepts `^0.9.0` as its peer.
- List apps use the shared `ContextSwitch` from `@sempods/app-ui`: a spacious
  two-line trigger, Contexts grouped by Pod and a **Read only** mark. It only
  selects; changing what is shared stays in `AppAccess`. The SDK owns generic
  loading, retry, selection and authorization feedback. The skeleton example
  now re-exports the standard instead of copying its implementation.

Startup splash (sempods/sempods-apps-template#166):

- The skeleton's `index.html` shows a static startup splash inside `#root`
  until the app's script has run: the app's icon (`/favicon.svg`) and name,
  centred, with no sign-in wording or controls and a polite status region.
  Its inline styles follow the light or dark system appearance and an
  appearance set on `<html>` (`color-scheme`) before the first paint, through
  a new `<meta name="color-scheme" content="light dark">`. It has the layout
  of the SDK's startup screen (sempods/sempods-typescript#304), so the hand-over
  has no visible jump.
- The generated `pageTitle` plugin fills the splash's `__APP_NAME__` (the
  name in the page's language, or the source name for an app that follows
  the browser) and its theme colours (`__THEME_TEXT_LIGHT__`,
  `__THEME_TEXT_DARK__` beside the existing background placeholders).
- An app whose theme the tooling cannot read gets the defaults of the SDK
  0.9 surfaces and the UI kit's palette (`#f7f9f7`/`#131b18`, text
  `#26382f`/`#e5ede8`) instead of white and SDK 0.8's grey, for its splash,
  theme-colour meta elements and manifest; the splash then hands over to the
  startup screen without a change of colour.
- React's first render replaces the splash, in the same frame, with the
  SDK's startup screen (`AppStartup`), which `AppAccess` shows since SDK
  0.9.0 while `useAppState().starting`; it adds progress only after 350 ms.
- `pnpm run check` and `build-site` report a built `index.html` that still
  contains one of these placeholders, or a splash icon that names no file of
  the build.
- `migrate` adds the splash to an app whose `index.html` still has the
  skeleton's empty `<div id="root"></div>` and uses the generated plugin.

Preferences example (sempods/sempods-apps-template#178):

- `src/examples/Preferences.tsx` follows a choice made in another tab of the
  same app: `usePreferences` listens to the `storage` event for the app's
  key, and for a cleared storage, and applies the stored appearance and
  language at once. The runtime and the provider stay mounted, so open
  edits and drafts remain. Its test notes add a second tab of the app,
  which shows that the app is open elsewhere in the chosen language and
  appearance.

Settings dialog (sempods/sempods-apps-template#187):

- New example, unmounted: `src/examples/PreferencesDialog.tsx` shows the
  Preferences example's appearance and language, and larger text as an
  app's own preference, in a Settings dialog from the header's menu, and the
  same content in `AppAccess`'s `settings` above the sign-in screen. It
  composes the UI kit's `Dialog`, labelled single-choice `ToggleGroup`s
  with `disallowEmptySelection` and a `Toggle`, with 44px targets that wrap,
  a check mark on the current choice and no app CSS. Another setting is
  another child of its content; there is no settings framework.
- `usePreferences` keeps one source for every choice: `Preferences` gains
  `largeText`, applied as a factor of 1.125 (`--text-scale`) on the root size
  that the app's `src/index.css` sets, so an app made larger with the sizing
  recipe grows from its own size. Choices apply in layout effects, in the
  frame they are made in, and importing the module without a page (a host
  test) no longer touches the document. The example's texts are exported
  as `preferenceTexts`.
- The example's first lines add a script to `index.html` that applies a
  stored explicit appearance and the larger text to the static splash before
  the app's module loads, per app and without failing on blocked or invalid
  storage. "System" keeps following the device. The installed app's launch
  screen before the page stays the browser's.
- The app workflow's Preferences entry describes the variant. The self-test
  builds it and checks, at 375px light and dark: the dialog from the menu
  and from the sign-in gate with the keyboard, arrow keys and Space, a
  choice that cannot be emptied, Escape returning the focus, German at once
  beside an unsaved draft, the larger text across closing and a reload, also
  on a 125% root, and the splash before the module for a stored appearance
  opposite to the system, invalid or blocked storage, another app's choice
  and the larger text on a 125% root.

Shared implementation in the tooling (sempods/sempods-apps-template#177):

- New exports `@sempods/apps/vite` and `@sempods/apps/browser-theme`, with
  TypeScript declarations (see the package README). The generated
  `vite.sempods.generated.ts` keeps its exports (`base`, `pageTitle`,
  `server`, `pwa`), so `vite.config.ts` stays as it is, but now holds the
  app's data and calls `sempodsPage(…)` and `sempodsPwa(…)`: icon reading
  and digest checks, icon emission and dev serving, the page-head
  transformation and the service-worker settings come from the tooling and
  no longer repeat in every app. Built pages, emitted icons and PWA options
  are unchanged. In a repository with three apps the generated Vite
  configuration shrinks from 309 to 128 lines.
- The skeleton has no `src/browser-theme.ts`: `src/main.tsx` calls
  `followBrowserTheme()` and stops it on hot module replacement; the
  Preferences example imports `syncBrowserTheme()` from the package. The
  browser export has no imports and adds no Node code to an app's bundle.
- Every app declares `@sempods/apps` in `devDependencies` at the tooling's
  exact version, so a standalone install builds with declared dependencies
  only. `new-app` writes it, `check` reports a missing or different version,
  and `migrate` sets it to the installed version and installs, also for a
  release with an unchanged starter. `vite` and `vite-plugin-pwa` are
  optional peer dependencies of the tooling for the export's types; the root
  does not install them.
- `migrate` replaces an app's `src/browser-theme.ts` that still is the
  `0.11.0-dev.1` copy with a short module that keeps its imports working on
  the shared helper. A copy the owner changed stays as it is, with a note.
- Startup markup, splash styles and palette tokens stay in each app's
  `index.html` and theme files: they paint before any script and remain
  plain HTML and CSS the owner can change.

Row notices on narrow screens (sempods/sempods-apps-template#180):

- In the list, log and collection examples a row's `UpdateNotice` takes
  the row's or card's full width below its controls: the row wraps and the
  notice sits in an app-owned `basis-full` element that is hidden while
  empty. Before, at 375px a long name such as "Geschirrspülmaschinentabs"
  left an unconfirmed deletion's notice about 39px wide and 1,440px tall.
- Names break anywhere (`wrap-anywhere`), so a long word keeps the checkbox
  and Delete on the row's line and no longer widens a collection card past
  the screen.
- The self-test renders the three examples with the SDK's components and
  synthetic rows at 375px and 1280px, light and dark, and checks the
  notice's width, 44px targets, unchanged plain rows and the notice's text
  contrast. The app workflow and the visual check describe the composition.

SDK 0.9.0-dev.2:

- The list example ticks a row with the UI kit's `Checkbox`, a 20px box in a
  44px target named "Done: …", instead of a native checkbox in its label
  (sempods/sempods-typescript#337).
- The Preferences example marks "Deutsch" and "English" with `lang`, so a
  screen reader reads each language name in its own language
  (sempods/sempods-typescript#338).
- The ContextSwitch example and the app workflow name `texts`, the app's
  word for its Contexts in the chooser's messages, such as "Loading lists …"
  (sempods/sempods-typescript#328); with a single Pod the chooser shows no
  Pod line (sempods/sempods-typescript#344).
- The app workflow says that `nav.link` marks a link to the shown place with
  `aria-current="page"` and that a ghost view link shows it as chosen
  (sempods/sempods-typescript#342, sempods/sempods-typescript#343), and
  names `SuggestField`'s `suggest={false}` for an exact address
  (sempods/sempods-typescript#324).

SDK 0.9.0-dev.3:

- `ContextSwitch` only selects (sempods/sempods-typescript#365): it marks
  read-only Contexts with **Read only** instead of permission icons and has
  no legend, address details or permanent sharing action. A Pod that shares
  no readable Context offers sharing there, named by `texts.shareContexts`
  ("Share lists …"), which replaces `shareMore`. The ContextSwitch example
  and the app workflow say so.
- **Change sharing** in `AppAccess` and the chooser's sharing ask the Pod for
  its consent page even when it could reuse the app's grant
  (sempods/sempods-typescript#362).
- `DialogFooter` keeps its actions in one row inside the dialog, Cancel
  first, wrapping instead of overflowing (sempods/sempods-typescript#368).
- New opt-in SDK features need no template change: a silent first sign-in
  for a deployed app bound to one Pod (sempods/sempods-typescript#373),
  creation and modification timestamps (sempods/sempods-typescript#367),
  `ContextView.values` for one value at a time
  (sempods/sempods-typescript#370), and `media` and `notice` on
  `SuggestField` (sempods/sempods-typescript#361).

SDK 0.9.0-dev.4:

- New apps render the SDK's `<Notices />` once beside `AppAccess`: the access
  prompts and the app's own app-wide notices share one stack outside the
  page's flow, inside the sign-in gate before sign-in
  (sempods/sempods-typescript#385). The skeleton's `NewVersionNotice`
  publishes through `useNotice` and stays until dismissed instead of adding a
  paragraph to the page. The app workflow says so.
- **Pods & sharing** lists each Pod in a row whose **⋯** button holds
  **Change sharing**, **Use this Pod** and **Sign out on this device**, or
  **Sign in** and **Remove from this device** for a remembered Pod;
  **Connect another Pod** is a step of the dialog and **Read and write**
  reads **Can edit** (sempods/sempods-typescript#386). The app workflow
  describes the dialog that way and has an app that reads every connected
  Pod pass `podView="combined"`.
- `pod.find` returns its nodes normalized: `@id` stays the IRI string,
  `@type` and every other value become arrays
  (sempods/sempods-typescript#418); upgrade note 16 says what an app that
  reads them checks.
- Several tabs of an app share their sessions instead of reporting the
  second one busy, and a failed **Change sharing** keeps the session
  (sempods/sempods-typescript#374, #393).
- `RemoveButton` shows the UI kit's new `DeleteIcon` (Lucide `Trash2`, 1rem)
  and `ResourceEditor` orders its actions Delete first and Save last
  (sempods/sempods-typescript#389, #401). The skeleton passes neither
  children nor position-based styles, so its examples need no change.
- The skeleton's `lucide-react` is 1.77.0, the version of the UI kit.
- New opt-in SDK features need no template change: a Markdown view and
  field from `@sempods/app-ui/markdown` with optional peers
  (sempods/sempods-typescript#395), `DateChoice` with presets and a minimum
  (#400), `InlineTextEdit` (#394), the confirmed modification time on list
  rows (#387), several Pods read without a token (#372), overview rows across
  connected Pods (#408), and Find observations, `findFlat` and a type filter
  (#418).

Ticks in the list example (sempods/sempods-apps-template#188):

- A press on a row's checkbox shows the tick at once, with a spinner in
  Delete's place and a spoken "Saving: …"; the box keeps its focus and takes
  no second press until the SDK settles the write, and other rows stay
  usable. Done items follow the open ones under a "Done" heading. Only a
  confirmed write (`saved`) moves a row there, after a 180 ms collapse that
  a list read during it does not end early, at once with reduced motion;
  focus moves on to the next usable checkbox, also across groups, or the
  one before; alone in the list, the row takes it back in its new group. A
  refused, conflicting, unconfirmed or unsent write drops the tick and
  leaves the row's notice and recovery. The ticks are
  presentation only, in the example's `useTicks`, per target and mounted
  screen: the SDK's confirmed data and outcomes stay the evidence
  (sempods/sempods-typescript#104), and nothing is retried. The app
  workflow says so.
- The self-test drives these ticks in a browser at 375px, light and dark
  and with reduced motion: delayed confirmation, refusal and uncertainty,
  two rows at once, a tick back from Done, a list read during the exit,
  focus by keyboard also in a one-item list, an unmounted screen and a
  changed target.

Source badge for combined views (sempods/sempods-apps-template#196):

- A new skeleton example, `src/examples/SourceBadge.tsx`, names where an
  entry comes from in a view that combines contexts or Pods: the UI kit's
  outline `Badge` with the labels of `usePodContexts`, the context's label
  in one Pod and the Pod's label added on every row once a combined view
  has a second Pod. The text is the identity; a quiet tint derived from the
  Pod's address and the context's IRI only decorates it and gives way in
  forced colours. Long names wrap.
- The app workflow shows the badge under an entry's title, in its details,
  in a grouped confirmation and as the selected value of a destination
  control, and keeps it passive. Because `usePodContexts` makes `AppAccess`
  leave the context chooser to the app, an app that works in a selected
  context mounts `ContextSwitch` beside the badge.

Tooling (sempods/sempods-apps-template#153):

- Tooling Playwright is 1.65.1, the version of the SDK's browser gate. The
  1.64.1 pin of `0.11.0-dev.1` is lifted: since SDK 0.9.0-dev.2 the SDK's
  questions sit beside the content that React Aria makes inert, so
  Playwright 1.65 clicks them without `force`
  (sempods/sempods-typescript#264). Playwright 1.65 and later still refuse a
  control with an inert ancestor, also in a native modal dialog.

Instructions:

- The app workflow and the setup guide describe `app.json`, `details.md`,
  `catalog` and `--text-language`; the app workflow describes `icon.svg` and
  what the installed app takes from `app.json` and the theme. The publishing
  guide lists the published descriptions, the cross-origin header a host must
  send for them, and how to check it, and describes the overview.
- The app workflow has a section for "share another list" and "change the
  app's access" (sempods/sempods-apps-template#186): the standard controls
  that already offer it, `useContexts().share()` and `authorize(id, {
  intent: 'change-sharing' })` for an own button, and the SDK's reference for
  the flow. It tells this apart from choosing a shared context and from
  inviting another person.
- A sizing recipe, `instructions/sizing.md`, linked from the app workflow and
  the visual check, makes a whole app larger without restyling SDK controls:
  a relative root font size, real touch targets measured apart from boxes
  and rows, one action column for fixed-size SDK and `rem`-based kit
  controls, and checks that end on the owner's phone. The app workflow adds
  that actions side by side that should look alike share one variant
  (sempods/sempods-apps-template#189).
- The app workflow describes a flat list toolbar from public UI-kit
  controls (sempods/sempods-apps-template#194): routed views underlined on
  the strip's edge after the kit's "Views on one baseline" recipe, ghost icon
  actions in the list header, a list-wide action outside the `nav`, kept
  keyboard focus, and the same trash glyph for a row's `RemoveButton` and a
  list-wide `DeleteIcon`. The visual check compares the toolbar at 375px
  and at desktop width.
- The app workflow describes an item with a title, draft actions and
  optional Markdown notes from `@sempods/app-ui/markdown`
  (sempods/sempods-apps-template#195): the optional peers added only to an
  app that uses them, a title-first creation that names its destination
  beside the add action, one `ResourceEditor` whose Save writes title,
  draft actions and notes together, notes that open for reading with an
  explicit switch to writing and a preview, `MarkdownView` wherever the
  notes are only shown, and a check of keyboard order and long notes at
  375px. The skeleton gains no example and no dependency: the kit's
  README carries the compiled recipe at the installed version.

### Upgrade notes

Existing app palettes remain owned by the app; new defaults do not replace
them. Step 6 describes how to adopt the shared appearance. See the
[colour workflow](instructions/colours.md) for role ownership, customization
and installed-device limits.

1. `migrate` writes `apps/<id>/app.json` for every app and removes `title`
   and `description` from `apps.json`. For an app whose `language` is
   `auto`, it takes the texts as English (`"lang": "en"`) and says so in its
   notes. Check each such `app.json` with the owner: if the name and
   description are German, set `lang` to `de`. If an app already has an
   `app.json` that holds something else or other texts, `migrate` stops
   before it changes `apps.json` and names the file; decide with the owner
   which file or texts to keep, then run it again.
2. `pnpm run check` then lists each app shown in both languages whose
   description lacks the other language. Add it as `description_localized`,
   in the owner's words or as a translation the owner confirms, and add
   `name_localized` only when the name differs in that language.
3. `migrate` regenerates `vite.sempods.generated.ts` of every PWA with the
   new manifest; no extra regeneration is needed at this point. For an
   existing app with a readable theme, its installed `theme_color` changes
   from white to the light primary (or the light background if the primary
   is missing), and its launch background takes the light background.
   This happens even when the app keeps its existing palette. Review that
   static colour in both modes; to keep a chosen installed colour, override
   the manifest in the app-owned `vite.config.ts` as the colour workflow
   shows. App source is unchanged. For an app whose icon is not the
   tooling's monogram, run `pnpm run icon <id>` from its existing
   `apps/<id>/icon.svg`. If that source is missing, ask the owner for the
   icon as a square SVG and save it there, or draw the monogram instead.
   Until then `pnpm run check` reports the missing launcher icons.
4. `build-site` now refuses what `pnpm run check` reports about texts, so
   fix those before the next publication. A site on a host other than
   GitHub Pages, Netlify or Cloudflare Pages needs the header
   `Access-Control-Allow-Origin: *` for `/apps.jsonld` and each
   `/<id>/app.jsonld`, as the publishing guide describes.
5. The overview needs no change of its own. Its header shows the catalog's
   name and description and offers the catalog's languages; without a
   `catalog` in `apps.json` it is titled "Apps". If the repository has none,
   offer the owner to add one as the app workflow describes. Its colours
   come from the `sage` theme; offer `catalog.theme` with the theme most of
   the apps use.
6. Existing app source is not replaced by the update. After migration, add
   `build.cssTarget: 'esnext'` to `vite.config.ts` for every app with an
   appearance setting, such as the Preferences example. Preserve the other
   build options. This fixes production builds ignoring an explicit
   light/dark choice, regardless of the palette or button style; it uses the
   modern CSS already required by the SDK/UI kit. Check the built app with
   an explicit appearance opposite to the device preference.

   Separately, offer the owner the shared sage/outline appearance and agree
   which visible changes to adopt; keep their palette and layout unless
   they choose a change. Apply the agreed skeleton changes:
   - For sage, copy `src/themes/sage.css` and import it from `src/index.css`.
     For outlined primary and text secondary actions, set
     `data-actions="inverted"` and `data-secondary="text"` on `<html>`.
   - Add the skeleton's `followBrowserTheme()` lines to `src/main.tsx` (its
     import from `@sempods/apps/browser-theme`, the call and the
     `import.meta.hot?.dispose` line), and copy the skeleton's two marked
     theme-colour meta elements with their `__THEME_LIGHT__` /
     `__THEME_DARK__` placeholders. Custom meta elements without the marker
     remain independent. Appearance settings call `syncBrowserTheme()` from
     `@sempods/apps/browser-theme`; do not copy the helper into the app.
   - Use `app.localized[useSdkLocale().language]` for the AppAccess name and
     description, and pass its icon without the header's `size-7` class.
     Use the same identity for the header. Keep owner translations and
     layout choices. The generated browser tab title remains the source
     name from `app.json`; it does not follow an in-app language change.
   - After changing the palette, run `pnpm run icon <id>` to redraw the
     monogram in the new theme's colours (an owner's `icon.svg` remains the
     source when present), then `pnpm run regenerate` to refresh the
     generated colours. Run `pnpm run check:theme <id>` and inspect light/dark
     browser chrome. The manifest keeps its light background;
     installed-device behavior still needs device evidence.

7. Run `pnpm run icon <id>` for each existing app, after preserving any custom
   artwork as `icon.svg`. Do not replace a custom icon with a monogram without
   the owner choosing that change. For different launcher composition add
   `icon-maskable.svg`; its essential mark belongs inside the centred circle
   of radius 40% of the width, not merely the middle 80% square. Review the
   PNGs and commit the generated `.sempods-icon.json` for custom artwork.
   Migration creates missing maskable/Apple variants only for recognized
   monograms; custom icons need this explicit generation. Rebuild to emit the
   versioned files and Apple link, preserving any deliberate owner link.
   Test an installed-app update as well as a fresh install. Browser identity
   updates may need acceptance; do not clear local app data as a routine fix.
   See the packaged icon workflow for platform-specific checks and limits.

8. Upgrade `@sempods/client-sdk`, `@sempods/app-sdk` and `@sempods/app-ui`
   together to the starter's exact version, following the SDK's migration
   guide from 0.8.0 to 0.9.0 in
   `node_modules/@sempods/app-sdk/docs/migration.md`. Then replace a copied
   ContextSwitch with the public adapter. Preserve domain words, icons,
   vocabulary and scopes, plus AppAccess for sign-in and management. Existing
   owner apps are never rewritten automatically.

9. `migrate` adds the startup splash to each `index.html` that still has the
   skeleton's empty `<div id="root"></div>` and lists it as updated;
   `regenerate` fills the splash's name and colours. For a page in another
   shape, copy the skeleton's `color-scheme` meta element, splash `<style>`
   and `#splash` markup into it only if the owner agrees, keeping their own
   markup. The splash hands over to the SDK's startup screen, which
   `AppAccess` shows by default since SDK 0.9.0; an app with
   `startup="none"` or its own access parts without `AppStartup` shows its
   content at the first render instead. Open the built app with a saved
   session, light and dark, and check that the splash and the startup
   screen show the same icon and name in the same place.

10. After updating the tooling, install its matching Chromium with
    `pnpm run check:theme --install-browser`. Keep normal locator clicks in
    confirmation checks; do not bypass actionability with forced clicks.
    An app's own Playwright tests on 1.65 or later follow the SDK's
    migration guide ("SDK questions in Playwright 1.65 and later"): drop
    `force: true` from clicks in SDK questions, and close an open modal
    before a step acts on a control behind it.

11. An app with a copy of the Preferences example keeps its copy. Offer the
    owner the skeleton's new `storage` listener in `usePreferences`, so a
    choice in one tab applies in the app's other open tabs; it needs no
    other change. Test it by changing the choice while a second tab of the
    app is open.

12. `migrate` adds `@sempods/apps` at the installed version to each app's
    `devDependencies` and installs; nothing else is needed for the generated
    configuration. An app from `0.11.0-dev.1` whose `src/browser-theme.ts`
    is still the skeleton's copy gets the short module on the shared helper,
    listed as updated. For a changed copy, `migrate` notes it: show the owner
    the difference from the skeleton's `src/main.tsx`, keep what they
    changed on purpose and use `@sempods/apps/browser-theme` for the rest.
    Then run `pnpm run check --standalone all`, and open a built app light
    and dark, with the system appearance changing while it is open.

13. An app with a copy of the list example keeps its native checkbox. Offer
    the owner the kit's `Checkbox` from the skeleton's
    `src/examples/ListScreen.tsx` (`aria-label`, `isSelected`, `isDisabled`,
    `onChange`); it keeps the 44px target and the row's name. An app with a
    copy of the Preferences example can add `lang` to its language choices
    as the skeleton does. An app with a ContextSwitch passes `texts` where
    its word for a Context is not "context". An app that compared places to
    set `aria-current` or a chosen look on its view links drops that, as the
    SDK's migration guide describes ("Current view links from the router").

14. An app with a copy of the list, log or collection example keeps its
    rows. Where its `UpdateNotice` sits beside the row's controls, offer
    the owner the skeleton's composition: `flex-wrap` on the row, the notice
    in `<div className="basis-full pb-2 empty:hidden">` (in a card,
    `basis-full px-2 empty:hidden`), and `min-w-0 wrap-anywhere` on the
    name's link. Check it at 375px with a long name and an open outcome,
    light and dark.

15. An app from an earlier 0.11.0 prerelease whose ContextSwitch passes
    `texts.shareMore` renames it to `shareContexts` with the shorter wording
    ("Share lists …") and drops `showAddresses` and `addresses`. Sharing
    controls of the app's own call `authorize(id, { intent:
    'change-sharing' })`; its sign-in controls stay as they are. An app with
    its own `DialogFooter` drops layout classes such as `flex-row flex-wrap
    justify-end` and minimum heights on its buttons, and puts Cancel before
    the answer. The SDK's migration guide describes each ("One row of
    actions in DialogFooter", "Change sharing shows the Pod's consent
    page").

16. An app from an earlier 0.11.0 prerelease follows the SDK migration
    guide's new 0.9.0 sections; its tests are what most often changes
    ("Pods & sharing grouped by Pod", "ResourceEditor actions in
    confirmation order", "The shared delete icon", "Confirmed modification
    time on list rows"). An app that calls `pod.find` reads the hits' nodes
    in their new normalized form even without the new options: `@id` stays
    the IRI string, while `@type` and every other value are arrays (a name
    is `[{ "@value": … }]`), so a label read as a string goes missing ("Find
    observations, the flat form and a type filter"). An app that shows
    several Pods at once passes `podView="combined"` to `AppAccess`. Its
    copy of `NewVersionNotice.tsx` keeps working as a paragraph. Offer the
    owner the skeleton's version: render `<Notices />` once beneath
    `SempodsProvider` beside `AppAccess` and publish the update with
    `useNotice`, as the SDK's migration guide describes ("App notices in
    the shared host"). Then check each in its own state: a waiting update
    shows inside the open sign-in gate, which holds back the access prompts;
    an access prompt shows at the bottom once signed in, for example after
    cancelling **Change sharing**, and tests find it by
    `[data-sempods-ui="prompt"]`.

17. An app with a copy of the list example keeps its rows, whose checkbox
    shows a tick only once the Pod confirms it. Where the owner wants an
    immediate tick, for example while shopping, offer the skeleton's
    composition from `src/examples/ListScreen.tsx`: its `useTicks` hook,
    the checkbox's `isSelected`, `isReadOnly` and `isDisabled`, the spinner
    and status in Delete's place, and the row's collapse in a `grid` with
    `inert` while it leaves. Group or filter rows by the tick while it is
    shown, as the example's `isDone` does, so the row leaves only after
    `saved`. Keep it presentation only: no own copy of the data, no retry.
    Check a slow, a refused and an unconfirmed tick at 375px, light and
    dark, and once with reduced motion.

18. An app with a copy of the Preferences example keeps its menu sections.
    If the owner wants a Settings dialog, room for the app's own settings
    or the choices before sign-in, offer the skeleton's
    `src/examples/PreferencesDialog.tsx`: take the skeleton's
    `Preferences.tsx` changes into the copy (`largeText`, layout effects,
    exported `preferenceTexts`) and keep what the owner changed, then wire
    the dialog in as its first lines say, with `--text-scale` in the root
    size of `src/index.css`. Its startup script in `index.html` reads the
    copy's storage key: `__APP_ID__` becomes the app's ID, as in
    `${app.id}:preferences`. Check both entry points with the keyboard, at
    375px light and dark, a language change beside an unsaved edit, larger
    text on the app's own root size, and a reload with an appearance
    opposite to the system.

19. An app with a combined view that names an entry's source its own way
    keeps it. Offer the owner the skeleton's `src/examples/SourceBadge.tsx`
    where the source shows in several places, so the title, details,
    confirmations and the destination control read alike. Where the app
    works in a selected context, mount `ContextSwitch` in the header with it:
    `AppAccess` offers no chooser while the badge is mounted. Check it at
    375px with a long name, light, dark and in forced colours, and switch
    between two readable contexts.

## 0.10.0

### Changes

SDK and UI kit:

- New repositories use SDK and UI kit 0.8.0 (`@sempods/app-sdk`,
  `@sempods/client-sdk`, `@sempods/app-ui`); `@sempods/apps` supports
  `^0.8.0` of all three. `AppAccess` shows sign-in as a gate above the
  content and outcomes as prompts that can be dismissed, keeps Pods the
  person signed out of with **Sign in** and **Forget**, and shows no loading
  panel at startup. The SDK's release notes and migration guide ship in the
  installed package.

Skeleton:

- `App.tsx` passes the menu's `ref` to `AppAccess` as `focusTarget`, so
  closing Pods & sharing returns the focus to the menu button.
- `src/examples/LogScreen.tsx` shows a stored day the formatter cannot show
  as stored (`format.dateOnly(day) ?? day`): the formatters return
  `undefined` instead of throwing.
- The session store double in `src/places.test.ts` has `remove`, which
  `SessionStore` requires.
- `App.tsx` wraps the frame in the UI kit's `I18nProvider` with the app's
  locale, so the kit's controls (menus, selects, calendars) follow the app's
  language and region, also when it differs from the browser's.
- New example, unmounted: `src/examples/Preferences.tsx` lets the person
  choose the appearance (system, light, dark) and the language (browser,
  German, English) in the header's menu, stored on the device. It keeps the
  palette roles, Tailwind's `dark:` classes, menus and the browser's bar in
  one mode, and changes the language without remounting the runtime
  (sempods/sempods-apps-template#142). A chosen language keeps the
  browser's region when it matches (English on en-GB formats as in Britain),
  through the new `chosenLocale` in `src/texts.ts`.

Instructions:

- The app workflow names the access gate, `focusTarget`, the safe-area
  insets of `ScreenDialog` and the date fallback; apps on public data
  (`signIn: 'optional'` or `'none'`); reads from every connected Pod
  (`usePodLoad(pod, …)`, `podReadLimit`, `pod.find`); and the SDK's recipes
  for RDF values, resource cards and public RDF.
- The app workflow names the UI kit's new menu options and recipes: choices
  as a section of `HeaderMenu`, unavailable choices, a quiet menu on rows
  (sempods/sempods-apps-template#116, #141, #145), `WorkspacePanel` for a
  nonmodal panel over a canvas (#143), `SuggestField` for a search or
  address bar with suggestions (#144), and the preferences example.
- The visual check looks at the sign-in gate after signing out, at insets in
  a `ScreenDialog` and at the focus returning from Pods & sharing.

### Upgrade notes

1. After `migrate`, `check` reports the SDK as outside the supported range.
   Run `pnpm run sdk-update <version>` with the SDK release this tooling
   names (now `0.8.0`), then follow the SDK's `migration.md`, "From
   0.7.0 to 0.8.0", for each app. The steps that touch app code are
   decisions for the app, not rewrites the migration makes:
   - a custom `openStore` or a test double of it adds
     `remove(id, expectedRevision)`; typed doubles of the runtime, the
     snapshot, `Connection`, `useApp()` or `BoundPod` add the members the
     guide lists;
   - each `format.dateOnly(value)` and `format.dateTime(value)` that a
     `try`/`catch` guarded, or that renders a stored value, becomes
     `format.dateOnly(value) ?? value`;
   - an app whose `HeaderMenu` opens `AppAccess` passes the menu's `ref` as
     `focusTarget`, as the skeleton's `App.tsx` does;
   - app CSS that adds `env(safe-area-inset-*)` inside a `ScreenDialog`
     goes; a bar fixed outside it keeps its own;
   - an app's own Pod menu or connection list built on `connections` or
     `usePodContexts()` now also lists remembered Pods: filter by
     `session.kind` or offer **Sign in** and **Forget** for them;
   - an app that copied a menu for sections, unavailable choices or a quiet
     row trigger, or composed its own nonmodal panel or search suggestions,
     can move to the kit's `HeaderMenu` options and recipes when the owner
     agrees; the copy keeps working.
   - optional, as in the skeleton: wrap the frame in `App.tsx` in the UI
     kit's `I18nProvider` with the app's `locale`.
2. End-to-end tests find the sign-in controls in the gate
   (`[data-sempods-ui="gate"]`), see no initial loading panel, and in a German
   app find the compact `Dialog`'s close button as "Schließen".
3. Check each app's sign-in, sign-out with a remembered Pod, **Forget** and
   the focus after Pods & sharing at 375px and desktop width, in light and
   dark mode, as the visual check describes.

## 0.9.0

### Changes

SDK and UI kit:

- New repositories use SDK 0.7.0 (`@sempods/app-sdk`,
  `@sempods/client-sdk`) and the UI kit `@sempods/app-ui` of the same
  version, which is released with the SDK. `@sempods/apps` supports
  `^0.7.0` of all three. The UI kit is shadcn/ui (style aria-nova) on
  React Aria for Tailwind CSS 4, with sempods adapters (`ScreenDialog`,
  `HeaderMenu`, `DateChooser`, `ActionButton`/`ActionLink`/`ActionGroup`,
  `ChipGroup`/`Chip`), the router `useNav` and a theme token contract with a
  bridge to the SDK's tokens. Kit fixes reach apps through its version.
- The UI kit joins the SDK in `update-policy.json` (`sdk`): the root declares
  it, an app declares it when it uses it, and `check` requires one version
  for all of them. `sdk-update` moves it with the SDK packages, adds it to a
  root that lacks it, checks that the release supports the SDK and moves it
  in an app only where the app declares it. `new-app` gives a new app the
  root's version. The Dependabot SDK groups include it. `build-site`
  publishes its licence notices with the apps that use it.
- The migration never adds the UI kit to a root at an SDK version that has
  none (before 0.7.0); its report says that `sdk-update` adds it.

Skeleton:

- Tailwind CSS 4 (`tailwindcss`, `@tailwindcss/vite`) and `@sempods/app-ui`.
  `src/index.css` declares the layer order
  `@layer theme, base, sempods, components, utilities;`, then imports
  Tailwind, the UI kit's styles and the app's theme; `main.tsx` imports only
  `index.css`. `vite.config.ts` adds the Tailwind plugin and raises Vite's
  chunk warning to 1000 kB: React, the SDK and the UI kit come to about
  570 kB minified (180 kB gzip) in one chunk.
- The four themes in `src/themes/` set the palette roles of the theme
  contract (`--background`, `--foreground`, `--card`, `--popover`,
  `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`,
  `--border`, `--input`, `--ring` with their foregrounds) in light and dark
  mode, instead of the `--sempods-*` tokens, which the kit's bridge now sets.
  Each passes `check:theme` in every action variant. Action variants switch
  with `data-actions` and `data-secondary` on `<html>`. The icon takes the
  theme's primary colour.
- The copied kit in `src/ui/` and the router in `src/routes.ts` are gone.
  `src/places.ts` is the app's address model (start page, a view per route,
  an item per resource address with its source Context, the callback and an
  explicit not-found place), and `App.tsx` routes with `useNav(places)`,
  passes the kit's `replaceUrl` to the runtime through `inApp`, uses
  `HeaderMenu` for the menu and shows a not-found page once the person is
  connected. `inApp` keeps the return of a callback without a matching
  sign-in, for example an expired one, in the app: the SDK returns such a
  callback to `/`, the site's overview, when `returnTo` is a function.
- New examples, unmounted like the list: `src/examples/CollectionScreen.tsx`
  shows notes as cards that open in a `ScreenDialog`, and
  `src/examples/LogScreen.tsx` groups entries by day, newest first, with a
  `DateChooser` for the day of a new entry (#111).
- `src/examples/ListScreen.tsx` is rebuilt on the kit: each item has its own
  address and opens in a `ScreenDialog` with the SDK's editor for the Context
  the address names; closing returns to the opener and reloads the list
  without waiting for it. The input of the bar at the bottom keeps its focus
  and the phone's keyboard while it adds several items: it ignores typing
  while a creation is pending instead of turning read-only, which closes a
  phone's keyboard; Add has `preventFocusOnPress`, and the submit handler
  focuses the input (sempods/sempods-apps-template#113). The collection and
  log examples do the same.
- `src/examples/ContextSwitch.tsx` replaces `ui/ContextSwitch.tsx`, built on
  the kit's menu parts. Its menu is as wide as the names need, up to 24rem and
  within the screen, and a long name without spaces wraps, as in the copied
  kit.

Addresses:

- `routes` in `apps.json` takes literal addresses of up to four segments
  (`tasks/add`); `build-site` writes their copies in subfolders.
- `resources` (new) declares patterns with placeholders for one segment each
  (`tasks/:id`, `tasks/:id/postpone`). The first segment is a word, so a
  pattern never catches the callback or the app's files; patterns that name
  the same addresses are refused. `build-site` writes `site-dist/_redirects`
  with one rewrite per pattern to the app's page, for hosts that read it
  (Netlify, Cloudflare Pages).
- The PWA navigation allowlist covers the start page, every route and every
  resource pattern, each with an optional query: Workbox matches path and
  query, so the start page with a query and every resource address now open
  offline.
- Sign-in returns to the address it started from with its query when the app
  declares it (start page, route or resource), otherwise to the start page,
  also in an app without routes. It drops the callback's parameters (`code`,
  `state`, `error`, `iss`, `response`), which the SDK refuses in a return
  address, and keeps the rest of the query. The generated `returnTo` is now a
  function for every app.

Tooling:

- `pnpm run check:theme [<id>]` (new; `sempods-apps check-theme`) builds each
  app that uses the UI kit, loads its stylesheet with the attributes of its
  `<html>` in Chromium and runs the kit's role check under a light and a dark
  preference, for every action variant. It prints one line per failing pair
  with the variants, colours, ratio and roles to adjust, reports a scheme the
  theme excludes as not sampled and names variants a sampled scheme skipped,
  prints the reports with `--json` and fails on any contrast failure, a
  checker error or an app with no sampled scheme. Playwright is a dependency
  of `@sempods/apps`; `--install-browser` installs its Chromium once.
- `migrate` names every app that still has the kit copied in 0.8.0, with the
  files that are as shipped and those the owner changed. It changes none of
  them.
- The web app manifest of an app with `"language": "auto"` names no `lang`;
  before, the PWA plugin filled in `"en"`. `regenerate`, which the migration
  runs, applies it (#112).

Instructions:

- The app workflow, the skill's visual check and the publish guide name the
  kit's components and adapters, the theme contract and `check:theme`, the
  address model with `routes` and `resources`, the source Context in resource
  addresses and the rewrite requirement for resource patterns. A component
  the kit lacks comes from `shadcn add` and is the app's own; copying a kit
  component to change it is a recorded decision.
- The app workflow says where a screen goes after a write: only after a
  confirmed result, back to where it was opened from, or for a creation in
  place to the new item when the owner asks for that flow, with the list
  reloading without being awaited (#114, #117).
- The app workflow designs a new app for the moment it is for, taken from
  the request's own words and examples. When two moments lead to different
  first screens, it asks one question that offers them. That moment, not
  only the data's shape, chooses among the example screens. Tests and the
  visual check use synthetic data as large as the real data, with long
  names, or, when nobody knows that size, an amount chosen to take the
  design to its limit and recorded as an assumption. A local preview with
  synthetic data covers layout, search and Back at that size; sign-in,
  reads, writes and access need the test context. At 375px the first screen
  still shows what the app is for, and Back returns to the list with its
  search and position.
- The app workflow stores a point in time with `dateTime` and a calendar day
  with `date`, not as text, and a reference to another thing as its IRI, not
  a copy of its name.
- The starter's `INIT.md` makes the first commit of a new repository hold
  all files `create` wrote together with the lockfile. Before, it said only
  to commit the lockfile, which left the starter untracked.
- The publish guide walks the owner through a Netlify project: the name
  first, then `configure-site`; "Other (configure manually)" instead of the
  app folder Netlify detects, with build command and publish directory; the
  "Powered by Netlify" badge off before the first visit; what the first
  deploy's log shows. A host must inject nothing into the pages, because a
  service worker keeps an injected page as it first cached it, and the
  deployment check looks for scripts on the callback page.

### Upgrade notes

1. After `migrate`, `check` reports the SDK as outside the supported range
   and, at the root, the missing `@sempods/app-ui`. Run
   `pnpm run sdk-update <version>` with the SDK release this tooling names
   (now `0.7.0`); it adds the UI kit to the root. Then follow the SDK's
   `migration.md`, "From 0.6.0 to 0.7.0": its styles now sit in the cascade
   layer `sempods`, so check the sign-in screen, the Pods & sharing dialog, an
   editor and a confirmation with each app's real stylesheet.
2. `pnpm run regenerate` (the migration runs it) widens the offline
   allowlist to addresses with a query and keeps the query on sign-in, also
   in an app without routes. Its `returnTo` is then a function, so a
   callback without a matching sign-in returns to `/`, the site's overview.
   Keep it in the app where `App.tsx` creates the runtime:
   `replaceUrl: (url) => replaceUrl(url.startsWith(app.basePath) ? url : app.basePath)`,
   or `inApp` from the skeleton's `src/places.ts` once the app has it.
3. An app with the copied kit keeps working; `check` does not require the UI
   kit. Move it to the package only when the owner agrees, as its own pull
   request, with the migration report's note for that app at hand:
   1. `pnpm add --dir apps/<id> @sempods/app-ui@<the SDK version>
      lucide-react@1.65.0` and
      `pnpm add --dir apps/<id> -D tailwindcss@4.3.3 @tailwindcss/vite@4.3.3`.
   2. Add `tailwindcss()` from `@tailwindcss/vite` to the plugins in
      `vite.config.ts`, as the skeleton does
      (`node_modules/@sempods/apps/skeleton/app/vite.config.ts`).
   3. Take the skeleton's `src/index.css`, with the app's theme name in its
      import line, and import only it in `src/main.tsx`. Move the app's own
      global rules into `@layer base` or into Tailwind classes; an unlayered
      element rule overrides every SDK rule.
   4. A theme the app kept as shipped: copy the skeleton's theme of the same
      name. A changed theme: carry its colours over to the palette roles
      (`--sempods-bg` → `--background`, `--sempods-text` → `--foreground`,
      `--sempods-muted` → `--muted-foreground`, `--sempods-line` →
      `--border`, `--sempods-accent` → `--primary` and `--ring`,
      `--sempods-on-accent` → `--primary-foreground`), add the other roles
      from the skeleton's theme, give `--input` 3:1 against the surfaces, and
      run `pnpm run check:theme <id>` until it passes.
   5. Replace `src/routes.ts` with the skeleton's `src/places.ts` and
      `places.test.ts`: a route `r` becomes `{ kind: 'view', route: r }`, the
      start page `{ kind: 'start' }`; `useRoute()` becomes `useNav(places)`
      once in the frame, `go(r)` `nav.go(place)`, `link(r)`
      `nav.link(place)`, and `replaceUrl` comes from `@sempods/app-ui`,
      passed to the runtime through `inApp` as the skeleton's `App.tsx` does.
      Declare an item screen's address under `resources` and open it with
      `ScreenDialog`, as the list example does.
   6. Replace each kit part: `Menu` with `HeaderMenu`, `Dialog` with
      `ScreenDialog`, `Composer` with the bar of the list example, `Tabs` with
      links (`nav.link`) or a View submenu of `HeaderMenu`, `ContextSwitch`
      with the skeleton's `src/examples/ContextSwitch.tsx`, the icons with
      `lucide-react`. Delete the files the note lists as shipped once nothing
      imports them. A file the note lists as changed holds the owner's own
      work: carry that change over into the new composition, or keep the file
      as the app's own and record that under Decisions in `NOTES.md`; ask the
      owner which.
   7. Run `pnpm run check`, `pnpm run check:theme <id>` and the visual check,
      including Back, Escape and Close with an unsaved edit, and record them
      in the app's `NOTES.md`.
4. Apps with resource patterns need a host that reads `_redirects`; check
   each resource address as the publish guide's deployment check describes.

## 0.8.0

### Changes

SDK:

- New repositories use SDK 0.6.0 (`@sempods/app-sdk` and
  `@sempods/client-sdk`), and `@sempods/apps` supports `^0.6.0`. The 0.6.0
  release notes and migration guide name what changes for apps: among others,
  `AppShell` and `ConnectionControls` are gone, row commands move to
  `mutate.for(item)`, SDK texts follow the browser language, lists keep their
  rows while reloading, a cancelled re-authorization keeps the session, and
  the leave confirmation shows above app dialogs.
- After an SDK update, `sdk-update` and the app workflow point to the
  installed release notes and migration guide
  (`node_modules/@sempods/app-sdk/docs/releases/<version>.md`, `migration.md`)
  instead of GitHub, and the workflow skips a section on adopting the release
  in the apps template.

Look:

- Four themes in the skeleton's `src/themes/`: calm (the default, graphite on
  white), fresh (teal), warm (terracotta on cream) and playful (violet). Each
  sets the six `--sempods-*` colour tokens in light and dark mode with at
  least 4.5:1 contrast, which a test checks; the SDK components read the same
  tokens, so a theme restyles the whole app. Fonts and corner radii stay the
  SDK's. An app imports one theme in `src/main.tsx`; `new-app --theme <name>`
  chooses it.
- The skeleton's `src/index.css` styles only the app's own markup and leaves
  SDK components (`[data-sempods-ui]`) alone, so `AppAccess` keeps its
  layout. App buttons read as text in the accent colour with a calm hover, a
  visible focus and 44px touch targets. Inputs have 44px targets; checkboxes
  and radios are a compact 24px box whose wrapping `<label>` is the 44px
  target, as in the SDK. Lists lose the browser's indentation and bullets.
- The page's `theme-color` follows light and dark mode, and the generated web
  app manifest uses a white background and theme colour instead of green.
- `new-app` draws the app icon as a monogram, the title's first letter on a
  rounded square in the theme's accent, instead of a plain green square:
  `public/favicon.svg` (in the theme's dark accent in dark mode) and the
  manifest icons `icon-192.png` and `icon-512.png`, all from the same strokes.
  A title that does not start with a letter A–Z, accents aside, gets the plain
  square. `pnpm run icon <id>` (new) draws it again after a rename or a theme
  change.
- The skeleton's header shows the app's icon and name, room for the app's
  icon actions and a menu (⋮) whose "Pods & sharing" opens `AppAccess`
  management as its dialog (`onClose`), with signing out inside. It replaces
  the "Data access" button. `AppAccess` shows the icon and the app's
  description on the sign-in screen, `<AccessNotice only="write" />` beside it
  says when a context is shared read-only, and the viewport adds
  `viewport-fit=cover` and `interactive-widget=resizes-content`.
- The skeleton has a small UI kit in `src/ui/`, styled by `ui.css` on the
  `--sempods-*` tokens: `Menu` (a button with a list of actions or choices;
  Escape, a press outside and the arrow keys), `ContextSwitch` (the everyday
  switch between the contexts shared with the app over the SDK's
  `useContexts`, in place of the header's `<h1>`), `Tabs` (views as links with
  their routes), `Composer` (an input bar fixed at the bottom, above the home
  indicator and, where browsers support it, the on-screen keyboard), `Dialog`
  (modal, a bottom sheet on phones, for example around a `ResourceEditor`)
  and line icons.
- The skeleton ships `src/examples/ListScreen.tsx`, not mounted: the SDK's
  quickstart screen built with the kit (loading and failed reads, an empty
  state, rows with a labelled checkbox, the item's `ResourceEditor` in a
  `Dialog`, `RemoveButton`, open outcomes and a `Composer`, which a list the
  person can only read does not show). It compiles with every app, so it
  stays valid against the SDK.

Content and configuration:

- Apps are international by default. `language` in `apps.json` accepts
  `"auto"`, and `new-app` uses it unless `--language de` or `en` fixes one
  language. The skeleton resolves the UI language and locale from the browser
  with the SDK's `resolveLocale` (German or English, otherwise English, with
  the browser's region for formats), passes both to `SempodsProvider` and
  sets `<html lang>`. For `"auto"` the generated configuration keeps
  `app.language` as `"auto"`, the manifest has no `lang` and the overview
  announces no language for the app.
- The skeleton keeps the app's own texts in `src/texts.ts`, one typed
  catalogue per language, read with the SDK's `useMessages(texts)` and tested
  in `src/texts.test.ts`; `src/start.ts` and its test are gone.
- The app title has one source, `apps.json`. The generated
  `vite.sempods.generated.ts` exports the Vite plugin `pageTitle`, which adds
  the title to the head of the served and built page; the skeleton's
  `vite.config.ts` uses it and its `index.html` has no `<title>` of its own.
  `check` reports a page with its own title and a `vite.config.ts` without
  the plugin.
- `apps.json` accepts an optional `description` (one short sentence), set by
  `new-app --description`. It becomes the generated `app.description`, which
  the skeleton passes to `AppAccess`, the manifest's `description` and the
  overview card's line.
- Apps can give their views addresses: `routes` in an app's `apps.json` entry
  lists lowercase English segments, for example `"routes": ["bought"]` for
  `/<id>/bought`. The generated `app.routes` lists them, and `build-site`
  writes `<id>/<route>.html`, so the published site answers each route
  without a rewrite and unknown paths still show the not-found page. The
  service worker serves the cached app for the start page and every route,
  and the generated `returnTo` is a function the runtime calls when each
  sign-in starts, so sign-in returns to the route the person is on.
- The skeleton's `src/routes.ts` provides `useRoute()`: the current route,
  `link(route)` for an `<a>` to it and `go(route)`, which switches views under
  the SDK's leave policy (`useApp().navigate`); back and forward are guarded
  the same way, and staying keeps the view and its address. It shows unknown
  paths as the start page and drops a trailing slash. The runtime's
  `replaceUrl` goes through it, so the return after a sign-in shows the right
  view.
- `migrate` moves existing apps where that is unambiguous: a `vite.config.ts`
  unchanged from the skeleton gets the `pageTitle` plugin, and a page whose
  only title is the app's title from `apps.json` loses it. It does so, and
  regenerates the apps, also for a release whose starter is unchanged. A page
  or `vite.config.ts` that is a symbolic link stops `update` and `migrate`
  before they change anything.

Instructions:

- App planning settles purpose, personal versus shared data and context
  access limits before generation, with at most three short questions at a
  time. The assistant proposes layout, theme, name and icon; a vague request
  need not wait for visual choices. Decisions go into the app's `NOTES.md`.
- The workflow chooses reusable data mappings from existing data and
  established vocabularies, preserving identities and fields other apps use.
  If the owner wants, optional read-only inspection through a connected MCP
  Pod informs this choice within an agreed scope. Setup and the user guide
  explain that MCP is optional and separate from signing in to the app;
  app trials still use synthetic data in dedicated test contexts.
- Before generation, the workflow settles what the app reads, where new
  records go and where existing records are edited: one context, several one
  at a time, read all and write in one, edit overview rows in their source
  contexts, or write into several. It starts from the installed SDK's path
  for that shape. The skeleton's notes record Data and Vocabulary decisions,
  including observed mappings and assumptions still to verify. Setup asks
  for one test context per context the shape uses.
- The app workflow starts a list from the list example, takes only behaviour
  from the SDK's examples, deletes rows with `RemoveButton`, relies on the
  SDK's list refresh when the page becomes visible again, adds kit parts only
  when the app needs them, and describes routes, renaming and themes. It is
  reordered: planning, optional data inspection, context shape, vocabulary,
  `new-app`, screen, views, configuration.
- A visual check before handover (`instructions/visual-check.md`): the
  assistant takes screenshots at 375px and desktop width, light and dark, with
  real states (empty, a few items, an open item, a notice), checks them
  against a short checklist, fixes what fails and shows the owner the 375px
  screenshot for a verdict. The app workflow and setup require it; visual
  checks are their own kind of evidence in `NOTES.md`. The docs no longer say
  the screen can be tried without a Pod: only the sign-in screen can.
- The setup record of new repositories names "Test Pod and contexts" and the
  owner's language for the app texts.

### Upgrade notes

1. The migration does by itself: it adds the root script `icon`, regenerates
   every app (`app.routes`, `app.description` as `null` until set, the
   manifest colours, the `pageTitle` plugin, the service worker's allowlist
   for routes), moves apps to the generated page title where that is
   unambiguous and replaces the viewport and green `theme-color` lines an
   app's `index.html` kept from the 0.7 skeleton, listed under "Updated". For
   any other app, `check` names what is left: add `pageTitle` from
   `./vite.sempods.generated.ts` to the plugins in its `vite.config.ts`, as
   the skeleton does, and remove the `<title>` from its `index.html`. A page title other than the one in `apps.json` was
   chosen by hand: ask the owner whether it should be the app's title, put it
   into `apps.json` and run `pnpm run regenerate`. Settle these cases before
   the SDK move: `sdk-update` ends with `check` and stops on them.
2. Then move the repository to SDK 0.6.0, on its own branch:
   `pnpm run sdk-update 0.6.0`. Until then `check` reports the SDK as outside
   the supported range, and apps created by `new-app` would use the old SDK
   with a skeleton written for 0.6.0. Then follow the SDK's migration
   checklist (`node_modules/@sempods/app-sdk/docs/migration.md`, "From 0.5.0
   to 0.6.0") for each app: replace `AppShell`/`ConnectionControls` with the
   skeleton's layout, move row commands to `mutate.for(item)`, handle
   `not-sent` results, and check texts and dialogs that tests match. Run
   `pnpm run check --standalone all` and list for the owner what to try on the
   Pod: sign-in, reload, editing, guarded navigation and recovery.
3. Existing apps keep their code, look and notes. When working on an app next,
   offer what the owner wants of the new skeleton, from
   `node_modules/@sempods/apps/skeleton/app/`, once the repository is on SDK
   0.6.0:
   - a theme: copy `src/themes/`, import the chosen one in `src/main.tsx`
     before `index.css`, remove the token block from `index.css`, and run
     `pnpm run icon <id>` for a monogram in its accent;
   - the scoped CSS rules of `src/index.css`, where the app still has global
     `header`, `button`, `input` or `select` rules: they stop shifting the
     sign-in form and placing the `AppAccess` icon beside its title;
   - the header with icon, name and menu, `src/ui/` and `AppAccess` with
     `icon`, `description` and `onClose`, with their texts in `src/texts.ts`;
   - routes, for an app that switches views by itself: copy `src/routes.ts`
     and `src/routes.test.ts`, pass `replaceUrl` to `createBrowserRuntime` as
     `src/App.tsx` does, list the routes in `apps.json` and run
     `pnpm run regenerate`; an app that rewrote its address after a sign-in
     can drop that code;
   - the browser's language: set `language` to `"auto"` in `apps.json`, run
     `pnpm run regenerate` and adopt `uiLocale` from `src/texts.ts` in
     `src/App.tsx` (passed as `language` and `locale`, and
     `document.documentElement.lang`), because `app.language` is then
     `"auto"`; read the app's texts from a catalogue with both languages
     through `useMessages`;
   - Design, Data and Vocabulary sections in `NOTES.md`, following the app
     workflow. Check personal/shared access assumptions, reuse of existing
     data and the separate destinations of new records and edits. Offer MCP
     inspection only when existing data is relevant and the owner wants it;
     record unverified assumptions when it is skipped. These instructions
     do not migrate existing Pod data.

## 0.7.1

### Changes

- The update skill starts the installed tooling directly on the branch of a
  version pull request, where pnpm refuses `pnpm run` until the new version
  is installed. It merges the default branch first when the branch is
  behind, and commits the result to the version pull request.

### Upgrade notes

None.

## 0.7.0

### Changes

- New repositories are created from a starter instead of copying the template
  repository: `pnpm create @sempods/apps <directory>` (package
  `@sempods/create-apps`) writes the starter of the published `@sempods/apps`
  version it depends on. The repository holds only owner files: AGENTS.md,
  INIT.md, README, user guide, skill adapters, workflows, workspace settings,
  `apps.json` and a root `package.json` that depends on `@sempods/apps`.
- `.sempods-baseline.json` records the package version and the content
  revision of the starter a repository was created from or last migrated to.
  The template version is the version of `@sempods/apps`; `.sempods/` is gone,
  and so is `update-template` with the code that served copies of the
  template (npm conversion, base inference from Git history).
- INIT.md keeps only the bootstrap steps (Node, pnpm, install) and the setup
  record; the setup procedure ships in the package
  (`instructions/setup.md`). Setup no longer adapts inherited files:
  there are no contributor documents, CODEOWNERS or DCO workflow to remove.
- The tooling commands come from the installed package: `sempods-apps
  <command>` behind the unchanged `pnpm run` scripts. `pnpm run regenerate`
  rewrites every app's generated configuration; the generated files name
  `@sempods/apps` in their header.
- `pnpm run update [<version>]` updates the tooling: it checks that Node and
  pnpm suit the target version and otherwise names what to upgrade first,
  installs the version and runs its `migrate`. `pnpm run migrate` applies the
  installed version's starter from the baseline. It applies only unambiguous
  changes and leaves everything else untouched, listed as manual cases in
  `.sempods-migration/` with the starter's versions and a merge suggestion.
  The assistant decides them with the update skill; `pnpm run migrate --done`
  confirms the decisions, regenerates the apps' configuration, installs and
  advances the baseline. Both commands refuse, before changing anything, to
  write through a symbolic link. `check` names an outstanding or open
  migration and the command for it.
- SDK and tooling version PRs come from Dependabot, in two groups ahead of the
  general npm group: both SDK packages across the root and every app, and
  `@sempods/apps`. They stay off until the owner removes the entry in the
  owner section of `.github/dependabot.yml`; security updates are not
  affected. The scheduled SDK update workflow, `sdkAutoUpdates` in
  `apps.json` and the Actions permission it needed are gone.
- `pnpm run sdk-update <version|latest>` stays the local command. It lets
  pnpm confirm the lockfile and checks the installed release instead of
  reading `pnpm-lock.yaml` itself. The checkpoint of an unfinished SDK update
  is `.sdk-update-pending` in the repository root. `sdk-update` does not
  start while a tooling migration is open or due; finish the migration
  first.
- `check` reports an SDK version outside the range the tooling supports, its
  `peerDependencies`. It no longer checks Markdown links.
- The starter README no longer calls the starter a preview.
- The CodeQL workflow runs only in public repositories, where code scanning
  needs no licence, and has the `actions: read` permission a private
  repository with a GitHub Code Security licence needs once its condition is
  removed.
- `build-site` writes the same layout for every host: `<id>/callback.html`
  and a top-level `404.html`. Netlify serves the callback from it without a
  redirect, so `_redirects`, `configure-site --host` and `site.host` in
  `apps.json` are gone.

### Upgrade notes

1. A repository from 0.6.x is a copy of the template and moves to 0.7.0 by
   hand:
   1. Finish an unfinished SDK update first (`.sempods/.sdk-update-pending`).
   2. Create a new repository with `pnpm create @sempods/apps <directory>`.
   3. Move the owner's content into it: `apps/`, `apps.json`, the owner
      section of AGENTS.md, the setup record of INIT.md (its starting version
      is now the `Created from` field) and `.github/CODEOWNERS` if the owner
      set one. Reapply the owner's own changes to other shared files, such as
      the README, where they still fit.
   4. In `apps.json`, remove `site.host`. An `sdkAutoUpdates: true` becomes
      the opt-in in `.github/dependabot.yml`
      ([setup](instructions/setup.md#enable-sempods-version-prs)); remove the
      field.
   5. Run `pnpm install`, `pnpm run regenerate` and `pnpm run check`.

## 0.6.1

### Changes

- Setup asks once whether the owner has a test Pod after the first screen
  works, falls back to English for an unsupported language and records each
  deferred or chosen preference in its own setup record field.
- The template's plan is retired: `docs/plan.md` is gone, and setup no longer
  lists it among the contributor documents it removes.
- `.gitignore` no longer lists `netlify-dist/`, which no script writes.
- `.sempods/README.md` lists `configure-site`, `build-site`, `sdk-update` and
  the shared instructions.
- The publish guide says where hosting credentials belong, that everything in
  a build is public, and that a sempods Pod fetches no DID document.
- The tooling scripts share their JSON and version helpers. A version that is
  not exact semver is now named in the error. Nothing else changes for owners.
- `pnpm run check` checks only the owner's apps. The template's script tests,
  its Markdown link check and its self-test run in the template repository
  only, so a copy's local check and CI no longer run them.
- The app skeleton names no SDK version: `new-app` gives a new app the root's
  SDK version, and `check` and `sdk-update` no longer read or write the
  skeleton's manifest.
- `apps.json` is required; a repository without it is reported instead of
  being treated as one without apps.
- The tooling commands find the repository from the directory they run in.
- The SDK update workflow no longer imports the tooling's internal modules: it
  reads `apps.json` directly and stages `apps/*/package.json` by path.

### Upgrade notes

1. `update-template` removes `docs/plan.md` if a copy still has it and lists it
   under "Removed". Nothing else to do.
2. If the owner relies on `netlify-dist/` being ignored, keep that line in
   `.gitignore`.
3. `.github/workflows/check.yml` and `sdk-update.yml` merge as shared files. If
   the owner changed them, keep the new conditions that run the tooling checks
   only in the template repository, and the staging by path.
4. A copy's check no longer validates Markdown links. If the owner relies on
   that for their own documents, say so; it is not part of the owner checks.

## 0.6.0

### Changes

- The assistant assumes no developer knowledge, builds small steps the owner
  can try and chooses routine SDK and RDF details itself. It asks about app
  behavior and data access in everyday terms.
- Setup reaches the first local interaction before adapting inherited files
  and offering optional review ownership and automatic SDK updates. Deferred
  preferences do not block setup completion.
- Scheduled SDK update jobs require `sdkAutoUpdates: true` in the owner's
  `apps.json` on the default branch, even if Actions permits PR creation or an
  organization-level variable enables updates elsewhere. A read-only job
  checks the committed choice first; manual dispatch remains available.
  App generation and template updates preserve this owner-owned field.
- `pnpm run configure-site --production <origin> [--preview <origin>]
  [--host netlify|cloudflare-pages|static]` records where the apps are
  published in a new optional `site` field of `apps.json` (schemaVersion stays
  1) and regenerates every app. Each app's `src/sempods.generated.ts` now holds
  `profiles`: the unchanged local profile and one `did:web` profile per origin
  (`did:web:<host>:<id>`, callback `https://<host>/<id>/callback`). Only the
  Vite build modes `sempods-production` and `sempods-preview` select a
  published profile; development, plain builds, `vite preview` and tests stay
  local. Changing the production origin needs `--change-domain`.
- Local installs have no minimum release age (`minimumReleaseAge: 0` in
  `pnpm-workspace.yaml`). With pnpm's default, a dependency younger than a
  day whose exact pin has no older alternative was installed anyway, added to
  `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, and the next
  `pnpm run` stopped because that setting had changed. Both npm Dependabot
  entries apply a three-day `cooldown` to regular version updates, and
  Dependabot attempts an age gate for newly resolved transitive dependencies.
  This is no universal age guarantee: local dependency changes (`new-app`,
  `pnpm add`, `sdk-update`), security updates and pnpm fallback paths can
  admit younger releases.
- `pnpm run build-site [--profile production|preview]` (or
  `SEMPODS_SITE_PROFILE`) builds every app with that profile into one static
  folder, `site-dist/<id>/`, and leaves each app's local `dist/` alone. It
  writes an accessible overview page at `/` from `apps.json` and each app's
  `icon-192.png`, `did.json` per app, the SDK's licence notices, and the routing
  for the configured host: Netlify gets one `_redirects` rule per callback;
  Cloudflare Pages and other static hosts get `<id>/callback.html`. Every
  site has a top-level `404.html`. The skeleton's `index.html` sets the
  referrer policy `strict-origin` for new apps.
- The new [publish guide](instructions/publish.md) states what any host must
  provide, with sections for Netlify (tested live on a two-app site with a
  preview address) and Cloudflare Pages (not tested by the template). The app
  workflow, `docs/start.md`, `README.md` and `INIT.md` point to it.

### Upgrade notes

1. Shared AGENTS.md and INIT.md changes preserve existing owner and setup
   records. Do not repeat completed setup. For an incomplete setup, build the
   first local interaction before offering optional repository preferences.
2. Scheduled SDK updates now skip the update job unless `sdkAutoUpdates` in
   `apps.json` on the default branch is `true`. If a copy used weekly updates,
   explain this change and use its recorded owner choice, or ask if no choice
   is recorded. Follow INIT's activation steps and verify both the committed field
   and the Actions PR setting. Leave a deferred choice inactive. Record the
   result without treating PR creation permission alone as an opt-in.
3. `update-template` regenerates `src/sempods.generated.ts` in every app.
   `app` and `runtimeOptions` keep their names and, outside a site build,
   their local values, so no owner file has to change.
4. An app that switched identities by itself before this release, for example
   with a `src/identity.ts` that picks a `did:web` identity in production
   builds ([#24](https://github.com/sempods/sempods-apps-template/issues/24)), should move to `configure-site`. Ask the owner first, run
   `pnpm run configure-site --production <the published origin>`, then let the
   app import `runtimeOptions` from `src/sempods.generated.ts` again and remove
   the interim file and its tests.
5. Choose the production origin once. A later change gives every app a new
   identity: every sign-in and Pod grant has to be made again.
6. `.gitignore` gains `site-dist/`. A copy that published with its own build
   or host setup before ([#24](https://github.com/sempods/sempods-apps-template/issues/24)) compares it with the publish guide:
   callback paths must answer `200` without a redirect, and on Cloudflare
   remove catch-all rewrites to `index.html`, which there also replace scripts
   and `did.json`. Replace it with `build-site` with the owner's agreement.
7. `pnpm-workspace.yaml` and `.github/dependabot.yml` are shared files that
   `update-template` merges. If pnpm had added entries to
   `minimumReleaseAgeExclude` in a copy, the merge keeps them or reports a
   conflict. Remove the entries pnpm added and the former `@sempods/*` line;
   keep exclusions the owner added on purpose and ask when unsure. An
   owner's own Dependabot cooldown choice stays.
8. Run `pnpm install --frozen-lockfile`, `pnpm run check --standalone all`
   and the template self-test; local and manual SDK updates remain available.

## Before 0.6.0

The releases 0.2.0 to 0.5.0 applied to copies of the template. Their changes
and upgrade notes are archived in the
[0.6.1 changelog](https://github.com/sempods/sempods-apps-template/blob/v0.6.1/.sempods/CHANGELOG.md#050).
