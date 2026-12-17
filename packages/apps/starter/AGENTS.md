# Working in this apps repository

Scope: the whole repository. Read the owner section below and any more
specific app instructions. Start from the person's request. Speak their
language, use their words for things on screen and handle the technical
work yourself. Assume no programming experience. Reuse earlier answers.

## Start each session

1. Read the [setup record](INIT.md#setup-record), `git status --short --branch`
   and the target app's `apps/<id>/NOTES.md`. Check the current code and data
   contract before acting on older plans. Respect local work and decisions.
2. In an existing clean checkout, follow the [session check](INIT.md#session-check)
   once, before branching, creating a worktree or making changes. For a new
   repository or missing dependencies follow [bootstrap](INIT.md#bootstrap).
   On first setup continue through the [setup procedure](INIT.md#setup-procedure).
3. Use `node_modules/@sempods/apps/instructions/app-workflow.md` and open
   `node_modules/@sempods/app-sdk/docs/ai-app-builder.md` explicitly. Follow
   the installed versions and the guides the task needs. For app-builder
   updates use `node_modules/@sempods/apps/skills/update/SKILL.md`.
   The adapters in `.claude/skills/` and `.agents/skills/` are optional.

## Build with the person

- Suggest one useful interaction. Ask only where the answer changes the
  outcome, who can see or change records, or what goes online. Choose the
  implementation. A reader, a chart or a page maintained through MCP can be
  the whole app. Keep an editor out of a read-only experience.
- Start with synthetic data. Check the vocabulary and source of existing
  records. Agree on the scope before inspecting real data, writing to a Pod,
  changing access or publishing. Keep private values and credentials out of
  chat, files, screenshots and logs.
- Test it, show a phone-sized screenshot and give a working local link with
  one action to try. Say what is simulated and what remains untested. Ask
  for feedback and apply it. Keep progress and decisions in the app's notes,
  repository choices below and setup progress in `INIT.md`.

The [short guide](docs/start.md) is for the person using the apps.

## Owner instructions

Updates must preserve the delimited section below verbatim. Only change it to
record this owner's instructions or decisions.

<!-- BEGIN OWNER INSTRUCTIONS -->

No instance-specific instructions recorded yet.

<!-- END OWNER INSTRUCTIONS -->
