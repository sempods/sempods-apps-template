# What to try when changing the app builder

The app notes and migration histories reviewed on 16 December 2026 cover
four personal apps and three apps from an organization. Both collections
had reached builder 0.12.0 and SDK 0.10.0. These are observations from
implementation records. They are useful prompts for a trial with the
[packed builder](maintaining.md#try-the-app-building-conversation).
Use invented records and a separate test folder.

## What changed as apps grew

| What the app needed | What the latest notes showed | What to try next time |
| --- | --- | --- |
| A shopping list used together | Two people could tick the same item. The app refreshed the list and checked an apparent conflict before deciding whether another write was needed. | Tick a stale item in two sessions. Keep unfinished text and focus. Confirm a matching result without a second write. |
| A task editor on a phone | The released dialog and Markdown controls replaced local fixes. Long German labels could still wrap the footer over the line being edited. | Test a short, narrow window and a long note. Record a real keyboard check separately. |
| A graph explorer | A former migration plan predated a simpler shipped interaction. The search field moved to the kit once it supported previews and notices. | Read the current decision before reviving a plan. Check source-specific failures, focus and old links after replacing a local control. |
| A public journal | The reader displays articles. A separate assistant prepares and updates them. Editorial conventions are stricter than the minimum a reader understands. | Change one translation, refresh the reader and verify the other language and attribution survive. Check what remains public after withdrawal. |
| A large directory | Counts and filters needed bounded, prioritized queries. The SDK's keyed loads replaced an app-specific loader. | Change filters quickly with a slow answer and a failed count. Verify the app keeps results scoped to the current choice. |
| A feed of existing articles | Splitting a slow join improved load time. Some titles contained whole posts and some images required a separate session. | Try unusually long text, missing media, several pages and Back. Distinguish measured live performance from demo timings. |
| A personal year in review | A sparse history needed its own experience. Missing source data made some comparisons unreliable. A shared link opened the recipient's own view. | Use two identities, sparse and incomplete records, and a previous year with zero results. Check exactly what a shared picture reveals. |

## Check the whole journey

- **A first sentence.** “I want to know what is happening in our garden.”
  Observe what the assistant proposes, which choices it leaves to the
  person and whether the preview works before connecting a Pod. Change
  the request to “My partner tells you what happened. I just want a
  calendar.” Check for stray editor routes and write requests.
- **Uncertain data.** Give the assistant an older app contract, a current
  example with a different value type and a shape that only covers one
  source. Check whether it identifies the disagreement and preserves data.
  Decline live inspection and verify that the preview can still proceed.
- **A later session.** Put a merged change on the remote main branch and
  start from a clean older worktree. Accept the sync. Confirm the assistant
  rereads the new baseline before offering a builder update. Decline the
  offer and continue the app. Repeat offline and during an edit.
- **An upgrade.** Try a pair with different SDK peer ranges, a custom owner
  rule, a local change to a shared file and a workaround that still matters.
  Confirm the shared migration finishes before the SDK change and the
  assistant distinguishes required repairs from optional redesign.
- **Publication.** Compare an empty site, a preview and the first real
  deployment. Check the owner sees which files become public and gets a
  single follow-up on an undecided GitHub preference. A prior refusal stands.

## What the 0.13.0-dev trial established

The published 0.12.0 creator made a temporary repository with SDK 0.10.0.
After adding one app, applying the packed 0.13.0-dev builder preserved its
source, notes and owner choices. Separate migration checks used the same
0.12.0 starter revision with GitHub proposals deferred and enabled. A local
Git fixture covered a branch behind main, fast-forward and divergence.

With two package managers installed, the outer command used pnpm 11.28.2
but a nested install found 10.15.0 on PATH. The next check rejected the
installation. Reusing the calling pnpm fixed the check, and adding a
second app and checking both worked in the same environment. The registry
lookup recognized the older published version. The packed package test
uses simulated newer releases to check the combined offer.

These are tooling checks. The conversation prompts above still need a
person trying the builder. No private Pod, real deployment or installed
phone was used for this trial.
