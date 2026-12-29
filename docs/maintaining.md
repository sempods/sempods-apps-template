# Maintain sempods apps

This guide applies to work on `sempods/sempods-apps-template`, the source of
the tooling package `@sempods/apps`, its creator `@sempods/create-apps` and the
starter that owner repositories are created from.

Read the [vision](vision.md) and the issue you work on; open issues hold the
planned work and open decisions. Use a branch from `origin/main`. The owner
merges; implementation is not approval or permission to publish, tag a release
or change repository settings.

## What this repository holds

- `packages/apps/`: the tooling package. `scripts/` holds the commands behind
  `sempods-apps <command>`, `api/` the exports apps import,
  `skeleton/app/` the start of a new app (`skeleton/ui-none/` its files
  without the UI kit's components),
  `instructions/` and `skills/` what an owner's assistant follows, `starter/`
  the files of a new owner repository, `update-policy.json` the role of each
  starter file, `test/` the script tests and `maintainer/` the checks and
  release scripts of this repository. `test/`, `maintainer/` and `starter/` are
  not published; the starter reaches owners as the packed snapshot `shared/`.
- `packages/create-apps/`: the creator behind `pnpm create @sempods/apps`. It
  depends on the `@sempods/apps` of the same version and runs its `create`.
- The repository root: this guide, the vision, the contribution guide and the
  maintainers' CI. Nothing here reaches an owner repository.

## Keep one instruction source

The [copyable prompts](../README.md#copy-one-prompt) both point at
[START.md](../START.md) on main. Keep that path stable. The start guide
hands off to the published creator and the owner's actual folder. It
must work while main is ahead of the published version.

The owner's assistant starts at the starter's `AGENTS.md` and `INIT.md`. These
route into the installed package's [app workflow](../packages/apps/instructions/app-workflow.md),
its focused guides and the [update skill](../packages/apps/skills/update/SKILL.md).
The skill adapters in the starter only point there. When changing a command or path,
check the starter's README, AGENTS.md, INIT.md, `docs/start.md`, the adapters
and the packaged instructions together. Verify skill frontmatter and links as
well as whether the instructions lead to a usable outcome. Keep user-facing
prose short; point to the SDK reference shipped in the installed package
instead of copying SDK manuals.

The packaged instructions and skills live in `node_modules/@sempods/apps` of an
owner repository. Link only within the package; name repository files such as
`AGENTS.md` or `INIT.md` in text. The starter names packaged files by their
`node_modules` path in text, because they exist only after `pnpm install`; its
bootstrap steps in `INIT.md` work without them. `pnpm run check` validates the
links of this repository, the package and the starter.

Write the starter and the packaged instructions for the owner of a repository
created from it. Keep maintainer topics out of them. Code adapted from SDK
examples keeps its Apache-2.0 notice; MIT-0 does not replace it.

## Starter files and updates

Every starter file has a role in `packages/apps/update-policy.json`, and a
test requires one for each:

- `shared`: AGENTS.md, CLAUDE.md, README, INIT.md, `docs/start.md`, the skill
  adapters and the workspace, Git, CI and Dependabot files. Merged on update;
  the delimited `sections` (the owner section of AGENTS.md, the setup record of
  INIT.md, the sempods version PR choice in `.github/dependabot.yml`) stay the
  owner's.
- `seed`: `apps.json` and `apps/.gitkeep`. Written once; the owner's from then
  on.
- `rootManifest`: `package.json`. Only the tooling, SDK and script entries
  follow updates.

App code and app notes belong to the owner. Packing writes the starter as a
snapshot with a content revision; `create` writes it into a new repository and
records that version and revision in `.sempods-baseline.json`. `migrate`
applies the installed version's starter from that baseline: the baseline's
snapshot comes from the installed package or, for an older version, from the
published one, so skipped releases need nothing in between. A release that
leaves the starter unchanged needs no migration. The script applies only
unambiguous changes; whatever needs judgment (both sides changed a file, a
dropped file the owner changed, an owner section that cannot be kept, a
file/directory collision, a rename by letter case only) becomes a manual case
that the owner's assistant decides with the update skill, confirmed by
`migrate --done`. `update` and `migrate` refuse to write through a symbolic
link. A shared file the starter drops is removed only where the owner left it
unchanged; keep that in mind before removing one, and do not rename a starter
file by letter case alone.

## Decisions

The vision records the direction. These decisions explain choices that the
files alone do not:

- **One shared SDK version.** All apps of a repository use one exact version
  of both SDK packages, one matching shipped reference and one update process.
  This is policy for reproducible builds, not a runtime requirement of one
  origin: the SDK namespaces sessions and locks by identity kind plus app DID
  ([session persistence](https://github.com/sempods/sempods-typescript/blob/012fa63cea292d6b63b71e3a17187710f7180d44/docs/migration.md#know-what-persists)),
  while the apps share the origin's browser security boundary. The starter's
  `package.json` pins the SDK for new repositories; the tooling's
  `peerDependencies` name the range it supports, and a test keeps both in step.
- **pnpm workspaces**
  ([#32](https://github.com/sempods/sempods-apps-template/issues/32)). People
  starting an apps repository expect pnpm, and the SDK repository uses it.
  `check` already finds undeclared imports, so the gain is familiar, consistent
  tooling rather than stricter dependencies.
- **Tooling as a package, repositories from a starter**
  ([#10](https://github.com/sempods/sempods-apps-template/issues/10)). Owner
  repositories contain only their apps and thin shared files; the tooling, its
  instructions and the starter come from published versions.
- **Shared app behaviour as package exports**
  ([#177](https://github.com/sempods/sempods-apps-template/issues/177)).
  Behaviour every app needs the same way lives in `api/` of the tooling,
  exported as `@sempods/apps/vite` and `@sempods/apps/data-contract` (Node),
  `@sempods/apps/browser-theme`, `@sempods/apps/web-mcp` and
  `@sempods/apps/callback-origin` (browser
  code without imports); generated
  files hold the app's data and call them. Each app declares the tooling at
  the root's exact version, like the SDK, so it installs and builds alone.
  Generate code into an app only where it is the app's data, and keep what
  must paint before any script (startup markup, splash styles, palette
  tokens) as the app's own HTML and CSS. The generated runtime's return-address logic is not shared yet.
- **UI kit and routing from a package**
  ([#120](https://github.com/sempods/sempods-apps-template/issues/120),
  [#121](https://github.com/sempods/sempods-apps-template/issues/121)). The
  hand-built kit gives way to shadcn/ui on React Aria, and the router to a
  package API, both in `@sempods/app-ui`, released with the SDK; apps own
  their theme and address model. The spikes record the evidence:
  [UI primitives](spikes/120-ui-primitives.md) and
  [routing](spikes/114-routing.md).
- **A data contract for every app**
  ([#234](https://github.com/sempods/sempods-apps-template/issues/234)).
  Every app ships SHACL shapes, synthetic examples and a guidance in
  `data/`; `check` requires them and `app.jsonld` links them through a PROF
  profile. Every generated app runs the SDK runtime, so there is no opt-out.
  Which shapes an app reads and writes is said in its shapes graph with
  `readsShape` and `writesShape` of `https://apps.sempods.org/ns#`, defined in
  `packages/apps/vocabulary/ns.ttl`: statements about apps, not Pod
  requirements, so they stay out of sempods-spec and
  `https://schema.sempods.org/`. Solid's `interop:AccessNeed` points to shape
  trees, `acl:` modes belong to authorizations and schema.org's
  `potentialAction` names the thing, not its shape. Shapes stay Turtle only.

The [installed-icon investigation](spikes/171-icons.md) records the generation,
update and device-evidence boundaries for the shared icon pipeline.

The [colour investigation](spikes/173-colours.md) records palette ownership,
store alignment and the limits of installed system-bar colours.

## Check

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm --filter @sempods/apps exec playwright install chromium
pnpm run self-test
```

`check` runs the script tests and the Markdown link check. `self-test` packs
both packages, creates a repository with the creator and installs the packed
tooling. It checks the session command against a simulated release pair,
creates, checks, configures and builds an app and runs `check:theme` on its
theme and on a broken one. It runs `check:splash` on the generated app and
both settings recipes, then verifies that a missing script and a change to
another app's preferences fail the check. Finally it migrates the app to a
later packed version with a manual case. It needs the npm registry and the
Chromium of the tooling's Playwright. CI runs both.

The packed browser checks enforce the generated CSP on local fixtures.
They cover catalog interactions, split imports, direct and callback
addresses, production and both preview modes, blocked inline and same-origin
scripts, and a cached Workbox shell across a policy change in Chromium.
Install Playwright's WebKit alongside Chromium and run
`SEMPODS_TEST_WEBKIT=1 pnpm run self-test` to repeat the script and origin
checks in both engines. The fixed preview holds stylesheets and scripts
until the browser requests the entry and its static dependency in parallel.
It then delays CSS until the first theme sync and checks the final colour.
It exercises entry timing, WebAssembly on the page and in a file worker
with and without an opt-in, and blocked blob workers and JavaScript eval.
The cache test loads an opted-in draft's local WebAssembly module offline
and verifies that withdrawing its permission updates another app's cached
policy with identical app code.
Host injection and actual installed devices still need separate verification.
The [Netlify badge trial](spikes/277-netlify-badge.md) compares delivered
scripts, browser execution and cached HTML on a Free team with a badge switch.

The self-test also uses the installed tooling's Playwright to click a native
modal beside inert content, where the SDK places its questions since
0.9.0-dev.2 ([SDK #264](https://github.com/sempods/sempods-typescript/issues/264)).
Keep the tooling's Playwright at the version the SDK's browser gate uses; an
update must pass this check without forced clicks.

### Validate an unreleased SDK together with the template

To try SDK source that is not published yet, build and pack client-sdk,
app-sdk, app-ui and, when the SDK exports `useWebMcpView`, web-mcp,
then run `pnpm run self-test --sdk-tarballs=/absolute/path/to/tarballs` here.
The tarballs must match the starter's current SDK version. The check installs
only those tarballs through overrides in its temporary owner repository and
also renders the standard chooser in the generated app. It changes no owner
checkout, registry or package pin. This is source-pair evidence only; before a
release, the starter pins and peer ranges name a published SDK and
`pnpm run self-test` passes without overrides.

The [public reading trial](spikes/268-public-reading.md) records the
conversation cases, generated reader checks and remaining release checks.

## Try the app-building conversation

Use the [lessons from existing apps](app-building.md) as regression cases.

When changing app-building instructions, try the packed release in a separate
owner repository. Use an assistant session with only the owner's vague
request, such as "Help me keep track of what I need to do", and the shipped
instructions. Observe whether it proposes a coherent screen for the moment
the request describes, asks about consequential choices before generating
the app and tests with as much synthetic data as the real data will have.
Rerun a request from an earlier trial and compare the first drafts; that
shows a regression. Whether the instructions carry over shows only with a
request their examples do not cover, such as "Complaints keep getting stuck
with us": observe whether the assistant asks itself about handover,
visibility and closing a case, and whether the owner's correction reaches
the next draft. Do not feed it the desired implementation or count a
simulated owner as an independent user test; a person without prompting
experience is the stronger test of the start.

Cover personal versus shared data and explain what a writer can change;
existing records with optional, scoped MCP inspection and with that step
declined; and an overview whose edits go to the record's source context while
new records have a chosen destination. Use at least two dedicated contexts
for the last case. Check reuse through two views of the same synthetic
records, including identity, language/status values and unknown properties.
Remove only test records created for the trial within the owner's agreement.

Follow the packaged visual check and collect the owner's verdict. Record the
package/SDK versions, prompt and answers, inspected scope, observed behavior,
checks and untested cases. Distinguish conversation evidence, browser tests
and code checks; none alone proves the whole journey. Turn failures into
instruction or SDK findings where they belong.

## Release

A change that reaches owners belongs to a release, and one release can collect
several PRs. Its first PR sets the `version` of both packages to the release's
prerelease, for example `0.8.0-dev` (semver; before 1.0 a minor release for
changes that need upgrade work), and adds a section `## 0.8.0` to
`packages/apps/CHANGELOG.md` with its changes and upgrade notes written for the
assistant that applies them. Later PRs extend that section; the PR that
completes the release sets the final version. Both packages always carry the
same version.

For each release set `sempods.sdk` in `packages/apps/package.json` to
the starter's exact SDK and refresh `sempods.highlights` with two or three
short benefits for owners (one line each, up to 200 characters). Cover
paired SDK improvements here when applicable. This metadata travels in
the npm manifest, so an older installation can explain the release
without downloading its code. Keep the technical migration instructions
in the changelog. When the packed version is newer than the stable npm
release, `pnpm run self-test` rejects an unchanged list of highlights.

After the last merge, the owner tags `v<version>` on that merge commit; the
tag publishes both packages. Tags are never moved. The repository ruleset
`protect-release-tags` protects `refs/tags/v*` against updates and deletion,
with no bypass actors; new tags remain allowed.

`.github/workflows/publish.yml` publishes `@sempods/apps` and then
`@sempods/create-apps` for a `v*` tag, only in this repository, through npm
trusted publishing with provenance; there is no npm token. The tag must equal
the packages' version. A release tag publishes to the `latest` dist-tag. A tag
with a prerelease part, for example `v0.8.0-dev.1` on a commit whose version is
`0.8.0-dev.1`, publishes to `next` for acceptance testing. Dependabot
proposes only the version of the `latest` dist-tag, so owners get version PRs
for releases, never for prereleases.

The npm trusted publisher of each package names this repository,
`publish.yml` and the `npm` environment, which requires the owner's approval
for every run and accepts only `v*` tags; both are settings outside the
repository. npm accepts a trusted publisher only for a package that exists, so
a new package is published by hand once, from the tarball the workflow would
pack.

## Handoff

Sign off every commit using the configured contributor identity
(`git commit -s`) and honestly attribute AI assistance. Open a PR linked to the
issue, record checks and remaining work, and request independent review of its
exact head SHA. Do not count review of an earlier head, or the author's own
checks, as independent approval.
