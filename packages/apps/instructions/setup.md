# Set up an apps repository

This is the assistant's setup procedure for a repository created from the
sempods apps starter. The repository's `INIT.md` holds the bootstrap steps and
the setup record; record progress only there. Follow the repository's
`AGENTS.md`.

## Check where you are

Inspect the worktree and the setup record before changing anything. The
repository needs `package.json`, `pnpm-workspace.yaml`, `.node-version`,
`apps.json` and `.sempods-baseline.json`; after `pnpm install`, the tooling
package `node_modules/@sempods/apps` and the SDK's reference
`node_modules/@sempods/app-sdk/docs/ai-app-builder.md`. If these are missing,
report that the repository is incomplete. Do not invent scripts, configuration
or a replacement SDK reference to work around it. Record the package and
version from `.sempods-baseline.json` in the setup record; do not edit that
file or anything under `node_modules`.

## Make the first interaction concrete

Use the request and setup record for the
[design conversation](app-workflow.md#start-a-new-app-with-a-short-design-conversation).
Start with what the owner wants to do, even if they just pasted a prompt.
Offer one small screen in their language. “I'll show the plants that need
water today, grouped by room. Will you tick them off here, or do you
already keep watering dates somewhere?” Use what they already told you.
Keep setup commands, hosting and the choice of a schema out of the opening
conversation. If access is unclear, build the safe part with synthetic data.

Apps follow the browser's language, German or English (otherwise English),
and carry their texts in both. Record the owner's language for writing them.
Fix one language (`--language de` or `en`) only when the owner asks for it.
If the owner's language is neither, explain the two available UI languages.
Choose a short app ID from the idea, such as `konsum`. The generator validates
IDs and reserved names. Record choices and progress as they become known.

Leave GitHub preferences until after the first local interaction.

## Create the first app and open it

Before calling `new-app`, check both the manifest and `apps/<id>/`. If the
recorded first app already exists consistently in both, reuse it and its notes;
skip generation. If only one exists, or the existing app may be unrelated, stop
that step and explain the mismatch. Never delete the folder, rewrite the
manifest or choose another ID silently to make setup pass. A failed command
leaves setup in progress; diagnose it before proceeding.

Follow [Create the agreed app](app-workflow.md#create-the-agreed-app)
from the repository root. Replace the sample notes and their contract with
the agreed interaction and vocabulary, including the screen in `src/demo/`.
For a new app run `pnpm run dev <id> --demo` in its own session and open
the printed `?demo` link. Keep an existing app's own preview when it has one.
Follow the [visual check](visual-check.md) before sharing the link.

Follow [Try it and recover deliberately](app-workflow.md#try-it-and-recover-deliberately).
Run `pnpm run check`. Give the person one working link and one action to
try in their own words. Say what they should see and what resets on reload.
Ask what they would change. A test Pod can wait until they want a live trial.
For that trial, use the agreed scope and the ordinary app address from
`pnpm run dev <id>` (for example `/notes/`). Keep the hostname and port
through sign-in.

## Choose repository preferences (optional)

When the owner uses GitHub, offer review preferences after the first
interaction, when relevant. “Should GitHub prepare future app builder
updates for you to review?” Use choices already given. Leave open questions
deferred and finish local work. If the owner wants
review rules, ask for the GitHub user/team unless it is known; do not infer a
handle from a display name. Write `.github/CODEOWNERS` for it, preserving
entries the owner already has. Record the owner's name if provided; it is not
a prerequisite for setup.

Record each preference in its setup record field. Distinguish an open choice
(`not chosen` or `deferred`) from an explicit `declined`, `pending` or
`enabled`. Leave deferred questions alone except for the one follow-up below.

### After the first app goes online

After the first successful production deployment with an app, revisit the
**sempods version PRs (Dependabot)** field once if GitHub is in use and
the value is still `not chosen` or `deferred`. For an older repository with
a confirmed live app, do this at the next handoff after upgrading. Check
the existing config first. If enabled already, record that. Otherwise ask
the question above in the owner's language and record the answer, or
`asked after publication`
if undecided. Never repeat the offer on later deploys, after a refusal or
twice in one conversation. For older setup records add the field inside
the record if missing. A preview, an empty site and `configure-site` alone
do not establish that an app is live. Treat an existing `off` as declined.

## Enable sempods version PRs

Dependabot opens version PRs for the repository's dependencies, but not for
the sempods packages until the owner opts in. In `.github/dependabot.yml`, the
entry between `# BEGIN OWNER SEMPODS UPDATES` and `# END OWNER SEMPODS
UPDATES` keeps them out. When the owner chooses version PRs, remove that entry
and keep the marker lines. The migration preserves this section. Follow
the owner's commit and review process. Record the change as pending until
it reaches the default branch. To turn
the PRs off again, restore the entry between the markers.

With the opt-in, Dependabot proposes the SDK packages and the UI kit in
one PR and `@sempods/apps` in another. Handle both through the
[update skill](../skills/update/SKILL.md). GitHub proposals are independent
of local session checks. Security updates use the repository's own settings
and work independently of this opt-in. Never ask for a token.

## Finish setup

Run `pnpm run check` again. Mark setup **done** when the app starts at its
assigned URL, its first interaction is built, checks pass and the owner has
given a verdict on the screen they tried. If feedback is pending, leave a
working link and mark that in the record. Record whether they saw the live app
or a local preview. Include outstanding Pod, login or installed-PWA
checks and deferred repository preferences in the setup record. For completed
setup, reopen the recorded app and follow its notes.

App builder updates follow the [update skill](../skills/update/SKILL.md).
Do not change the `@sempods/apps` version by hand. Publishing
follows the [publish guide](publish.md) when the owner asks for it.
