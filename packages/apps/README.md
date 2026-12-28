# @sempods/apps

Want to make your own app? [Copy a prompt into your AI assistant](https://github.com/sempods/sempods-apps-template#copy-one-prompt).
In an existing apps folder, just describe the change you want.

## Command reference

Tooling for a sempods apps repository: several small apps that share one SDK
version, each in `apps/<id>`, listed in `apps.json`. It ships the scripts, the
app skeleton, the instructions and skills an assistant follows, and the
starter of a new repository. Do not edit it in a repository that uses it;
your apps and `apps.json` stay yours.

Create a repository with `pnpm create @sempods/apps <directory>`
(package `@sempods/create-apps`), which runs
`sempods-apps create <directory>` of the same version. The repository's root
`package.json` runs the other commands through `sempods-apps <command>`:

- `pnpm run new-app <id>` creates `apps/<id>` with the root's SDK version,
  built with the UI kit `@sempods/app-ui`; `--ui none` leaves out the kit's
  components for an app on its own design system, and `--theme <name>`
  also takes a theme from `themes/` at the repository root.
- `pnpm run icon <id>` draws an app's icons again: from `apps/<id>/icon.svg`
  when there is one, otherwise the monogram in its theme's primary colour.
- `pnpm run dev <id>` starts that app; without an ID, it lists the apps with
  their development addresses.
- `pnpm run regenerate` rewrites every app's generated configuration from
  `apps.json`, for example after a tooling update.
- `pnpm run configure-site --production <origin>` records where the apps are
  published and regenerates their configuration.
- `pnpm run build-site` builds all apps, the overview and a page per app to
  share into one static site, `site-dist/`, with `_redirects` rewrites for
  the apps' resource addresses.
- `pnpm run check-deployment` checks the first HTTP responses of the
  selected site, using the same profile or preview origin as `build-site`.
  See [Check the deployment](instructions/publish.md#4-check-the-deployment)
  for the browser checks that still need the owner.
- `pnpm run sdk-update <version>` moves all apps to one SDK release: the SDK
  packages and the UI kit.
- `pnpm run update --check` looks for a compatible app builder update.
  `pnpm --silent run update --check --json` returns the status, installed
  and latest versions and, for an offer, exact target versions and available
  release highlights. The two registry queries run together with a 1.5 s
  timeout each. Successful lookups use a local 24-hour cache. Add
  `--refresh` to bypass it. A failed lookup is silent in text mode and
  returns `unavailable` in JSON. No install or migration runs.
- `pnpm run update [<version>]` checks that Node and pnpm suit the target
  version, installs it and runs its `migrate`. `pnpm run migrate` applies the
  installed version's starter to the repository from `.sempods-baseline.json`.
  It applies unambiguous changes and lists the rest as manual cases in
  `.sempods-migration/` for the assistant; `pnpm run migrate --done` then
  completes the migration. See the [update skill](skills/update/SKILL.md).
- `pnpm run check` checks all apps, each with its data contract in
  `data/`; `--standalone all` also installs, lints,
  builds and tests each app on its own, with the workspace settings, the
  patch files their `patchedDependencies` name and the files an app's
  `.oxlintrc.json` extends, such as a root file with rules for all apps. It
  reports an SDK version outside the range this package supports (its
  `peerDependencies`).
- `pnpm run check:content <shapes.ttl or URL> --pod <url> --context <iri>`
  checks one anonymously readable context against the reader's shapes.
  Use `--data <file.ttl or file.srj>` for local examples or an authorized
  SPARQL Results JSON export. The check reports how many focus nodes matched
  and names problems with the shapes' names, in English or with
  `--language de`.
  See [assistant-maintained apps](instructions/assistant-maintained.md).
- `pnpm run check:theme [<id>]` checks the contrast of the theme of each
  app on the kit's stylesheet in light and dark mode and every action variant, in Chromium through
  Playwright; `--json` prints the reports, and `--install-browser` installs
  the browser once.
- `pnpm run check:splash [<id>]` checks the [startup colours](instructions/visual-check.md#check-the-startup-colours)
  of the built page and the SDK together in Chromium. It shares the browser
  and the `--json` and `--install-browser` options with `check:theme`.

Contents:

- [App workflow](instructions/app-workflow.md) links to the
  [data model](instructions/data.md), [screen recipes](instructions/screens.md),
  [listing](instructions/listing.md), [visual check](instructions/visual-check.md)
  and [publication](instructions/publish.md). The [update skill](skills/update/SKILL.md)
  coordinates tooling and SDK changes.
- `skeleton/app/`: what a new app starts from: Tailwind CSS 4 and
  `@sempods/app-ui`, its themes, its address model and the list,
  collection, log and context switch examples. `skeleton/ui-none/` holds
  the files that replace the kit's components for `--ui none`. Files named `*.generated.ts` in
  an app are written from `apps.json`; do not edit them. `check` reports any
  difference, and `regenerate` rewrites them.
- `shared/`: the starter of this release, its files stored by content hash in
  `shared/files/` and indexed in `shared/snapshot.json`. A repository records
  the revision it was created from, or last applied, in
  `.sempods-baseline.json`.
- `vocabulary/ns.ttl`: the sempods apps vocabulary, `https://apps.sempods.org/ns#`,
  whose `readsShape` and `writesShape` say in an app's data contract and
  `app.jsonld` which data it reads and writes.
- `update-policy.json`: the role of each starter file on update.
- `CHANGELOG.md`: what each release changed, with upgrade notes.

Exports, which apps import; each app declares `@sempods/apps` in its
`package.json` at the repository's tooling version (`new-app` writes it,
`check` compares it, `migrate` moves it):

- `@sempods/apps/vite`: `sempodsPage(options)`, the Vite plugin for the
  page title, description link, initial theme colours, startup splash name
  and content-addressed launcher icons, and `sempodsPwa(settings)`, the
  `vite-plugin-pwa` options of an installable app. The generated
  `vite.sempods.generated.ts` calls them with the app's data. Node only;
  `vite` and `vite-plugin-pwa` are optional peer dependencies for the types.
- `@sempods/apps/data-contract`: `fieldModules(src)` and
  `compareFields(definitions, shapesFile)`, which the skeleton's
  `src/contract.test.ts` uses to compare the app's `fields()` definitions
  with its `data/shapes.ttl`: a SHACL engine checks sample records as
  `fields()` writes them. Node only.
- `@sempods/apps/browser-theme`: browser code without imports.
  `followBrowserTheme()` keeps every
  `<meta name="theme-color" data-sempods-theme>` at the page's resolved
  `--background`, including after stylesheets load or the system's appearance
  changes, and returns the function that stops it. `syncBrowserTheme()` does
  it once, after an explicit appearance choice.
- `@sempods/apps/callback-origin`: browser code without imports.
  `moveToCallbackOrigin(runtimeOptions)` moves a page opened on another
  origin than its identity's callback to the callback's origin, with the
  same path, query and fragment, and returns `true` then; the skeleton's
  `src/main.tsx` calls it first and starts nothing else when it moved.

Each ships TypeScript declarations next to it in `api/`.

`engines` names the Node and pnpm versions this package needs; read them with
`npm view @sempods/apps@<version> engines` before installing a version.

In its source repository, `starter/` holds the starter files and
`maintainer/` the checks and release scripts; neither is published.
