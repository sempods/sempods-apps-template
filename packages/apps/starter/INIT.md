# Start or resume work

This is the assistant's starting point for setup. Users can start with
[the short guide](docs/start.md). Follow [AGENTS.md](AGENTS.md) and preserve the
setup record below on later runs and updates.

## Session check

Once at the start of work in an existing clean checkout, check these in
order. Skip unsolicited checks during setup, ongoing edits, a merge, an
update or a migration (including `.sdk-update-pending` and
`.sempods-migration/`). Respect offline work and network restrictions.
Skip unavailable checks quietly. Never interrupt work for a failed lookup.

1. **Check the starting point.** If `origin` exists, use a short timeout
   and non-interactive Git to run
   `GIT_TERMINAL_PROMPT=0 git fetch --quiet --no-tags --no-recurse-submodules origin main`.
   Only after success, compare `git rev-list --left-right --count HEAD...origin/main`
   and the intended branch base (also `git rev-list --left-right --count main...origin/main`
   if starting from local `main`). A nonzero right count means commits are missing. Explain
   in the owner's language, e.g. “GitHub has changes that aren't here yet.
   Bring them in before we start?” After agreement, fast-forward a clean,
   strictly behind main with `git merge --ff-only origin/main` on main, or
   start new work directly from `origin/main`. For a diverged or existing
   work branch, explain the options and agree how to integrate its work.
   Never reset, stash or rebase on your own. If declined, keep the current
   base and skip the release offer so a merged update isn't offered again.
   After syncing, reread the local instructions and restore the locked
   dependencies before checking releases.
2. **Check the app builder.** After bootstrap, run
   `pnpm --silent run update --check --json` once. Only offer an `available`
   update. Use a relevant verified highlight in one or two everyday sentences
   in the owner's language. “I can now show you a preview with example
   data before sign-in. Update the app builder first?” Use only benefits reported
   for that release. If none are known, just offer the update. Keep package
   names and version numbers out of the question. On agreement follow
   `node_modules/@sempods/apps/skills/update/SKILL.md`. Otherwise keep working
   with the installed versions. No repeat prompts this session.

## Bootstrap

Handle these steps yourself. Explain only actions the owner needs to take.
Check `node --version` against `.node-version`. If it differs, switch with
the owner's version manager and name that version explicitly. With mise
prefix each command with `mise exec node@<version> --`. Keep `.node-version`
as the only version-manager configuration in the repository. If a system
install is needed, offer help and ask first.
`pnpm-workspace.yaml` sets `engineStrict`, so `pnpm install` stops
on an older Node.

Check `pnpm --version` in the repository root against `packageManager`
in `package.json`. If pnpm is missing, use `corepack enable pnpm` with
Node 24. Without Corepack, ask before installing pnpm globally with npm.
If several installations compete, put the chosen Node and pnpm first on
the session's PATH. Verify both inside the project.

Reuse a matching installation. For a committed `pnpm-lock.yaml` restore
dependencies with `pnpm install --frozen-lockfile`. For a new repository
run `pnpm install` from its root.
In a new repository the first commit includes all starter files and the
lockfile, before the first app. Follow the owner's commit policy. A missing
Git identity need not block the preview. Never invent one.

## Setup procedure

Follow `node_modules/@sempods/apps/instructions/setup.md`. It covers the first
app, optional repository preferences and when setup is done. Record progress
only in the setup record below.

## Setup record

The assistant updates only this record as setup progresses; updates preserve
it. Keep it free of credentials and private data.

<!-- BEGIN INSTANCE SETUP RECORD -->

- Status: not started
- Created from (`.sempods-baseline.json`): not recorded
- SDK version at setup (`@sempods/app-sdk` in the root `package.json`): not recorded
- Owner and review identity: not recorded
- Owner's language for the app texts: not recorded
- First app ID and idea: not selected
- Test Pod and contexts: not selected (optional; synthetic data only)
- sempods version PRs (Dependabot): not chosen
- Local URL and check result: not checked
- Pod exercise and remaining gaps: not tested

<!-- END INSTANCE SETUP RECORD -->
