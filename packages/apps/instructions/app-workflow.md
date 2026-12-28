# Create or change an app

Start from the person's words, even if they only describe a frustration.
Make one useful interaction they can try, then improve it with them.
Speak their language. Keep commands, package names, RDF and development
terminology in your working notes unless they ask.

## Pick up the request

1. Read `AGENTS.md`, including owner instructions. Follow the session check
   in `INIT.md` once per clean session, before starting work. Check for
   changes on `origin/main` first, then `pnpm --silent run update --check --json`.
   Follow the [update skill](../skills/update/SKILL.md) if accepted. Keep
   using installed references until an update actually succeeds.
2. On first setup follow `INIT.md` and [setup](setup.md). For an existing
   app, read local instructions and the **current** decisions, data contract
   and test gaps in `apps/<id>/NOTES.md` and `data/`. Check the code, installed
   versions and relevant migration notes. Old plans and superseded fixes
   are history. Never regenerate an existing app with `new-app`.
3. Open `node_modules/@sempods/app-sdk/docs/ai-app-builder.md` explicitly,
   then the relevant guides there, especially `react-authoring.md` for APIs.
   For screens use `node_modules/@sempods/app-ui/README.md`. Check the
   installed public types. Restore missing dependencies using `INIT.md`.
   Never edit installed packages, use an online guide in place of the
   matching reference or apply the SDK's contributor rules to an app.

## Start a new app with a short design conversation

Describe what the person will see or do in the first few seconds. For
“I never know which plant needs water”, put today's plants first. If they
say “I only know what room they're in”, group by room in the next draft.
Do not add a schedule, reminders or accounts without a need.

Ask one concrete question when the answer changes the screen, data meaning,
audience or authority. Ask at most three at a time. Reuse earlier answers.
Choose the name, layout, icon and palette yourself. Use existing design
rules, otherwise start with sage or a fitting [theme](colours.md).
Keep choices easy to change. Avoid a technical questionnaire.

| What the person wants | What to build first |
| --- | --- |
| “I keep forgetting what to buy.” | A quick way to add items and tick them off. Clarify whose list it is. |
| “Show me my year.” | A personal view of existing data. Verify who “me” is and what a missing number means. |
| “I'll tell you about our walks. Show the photos on a map.” | A reader and a separate [MCP writing workflow](assistant-maintained.md). Ask who can see the photos. |
| “Cases get stuck between teams.” | Ask who hands a case to whom and who may see or close it. Check what the Pod can enforce before promising roles. |

Follow [Work with Pod data](data.md) before choosing the model. Separate a
personal sign-in, a shared list and an anonymous public page. Establish who
writes, where changes go and which records already exist. Check the
[limits of a browser app](data.md#agree-who-uses-and-changes-the-data).
For a public collection, consider [questions visitors could ask their
browser AI](web-mcp.md) while discussing the audience. Offer one useful
question in the person's language when it fits. Continue with the ordinary
screen even if they decline or haven't answered.
You can show a synthetic draft while access or a mapping remains open.
Wait for agreement before reading private data, writing or changing grants.

## Change an existing app

For “it's slow”, “nothing shows up” or “I lost my place”, reproduce the
specific action before proposing a redesign. Check whether a read is
pending, refused, partial or actually empty. Measure slow requests and
rendering separately. Preserve working links, data, appearance and local
exceptions. Use a matching SDK feature when it covers the behavior. Verify
the original problem and a nearby failure case after the change. For a
change to records alone, use the authorized writer's guide and leave app
code alone.

When an app gains a public collection, check the decision in `NOTES.md`
and apply the same [visitor test](web-mcp.md) to the new audience. Keep
unrelated fixes and upgrades focused on the request. Respect “no” or
“later” unless the owner asks or the relevant circumstances change.

## Create the agreed app

Check both `apps.json` and the folder first. Only create a missing app.
From the repository root, adapt this example to the agreed idea.

```sh
pnpm run new-app konsum --title "Einkaufsliste" \
  --description "Was im Haushalt fehlt, für alle." --text-language de \
  --theme warm
pnpm run dev konsum --demo
```

`--text-language` names the language of the title and description (`de`
or `en`). Add the other description to [app.json](listing.md#describe-the-app-in-appjson)
for the default bilingual UI. For a single language use `--language de` or
`--language en`. Use `--ui none` for an app on its
[own design system](screens.md#own-design-system). PWA is on unless the
person opts out with `--no-pwa`.

## Build the screen

- Follow the [screen recipes](screens.md#build-the-screen) for layout,
  [components](screens.md#ui-kit-components) and [navigation](screens.md#give-screens-their-own-addresses).
  Use the person's domain words. Keep SDK sign-in, access and recovery.
  Adapt the sample editor and its [local demo](visual-check.md) together
  for a writing app. Replace both for a reader.
  A chart, a map or one public page can be the entire experience.
- Replace the sample fields, routes, text and
  [data contract](data.md#describe-the-data-contract) together. Keep the
  contract accurate for readers too. Confirm the result with synthetic
  examples. Follow [configuration and listing](listing.md) when changing
  `apps.json` or `app.json`. Run `pnpm run regenerate` afterwards.
  Never edit `*.generated.ts` or change the app identity by hand.
- Follow the [icon workflow](icons.md) after a name, artwork or theme change.
  Run `pnpm run icon <id>`. Check the favicon, header, sign-in and launcher
  at actual sizes. Keep original SVGs as sources.

Use the repository's Node and pnpm versions. Restore committed dependencies
with `pnpm install --frozen-lockfile`. Add dependencies to the app with
`pnpm add --dir apps/<id> <pkg>`. Keep the shared exact SDK versions and the
root lockfile. Ask before allowing an install script in `pnpm-workspace.yaml`.

Use the exact `path` and `devPort` in `apps.json` through login and callback.
If the port is busy, diagnose it. Run the dev server in its own session,
stop only your process and never kill processes by port or silently change
the callback address.

## Try it and recover deliberately

1. **Check the code.** Run `pnpm run check` at the root and any owner checks.
   Test domain logic in `src/<module>.test.ts` alongside the code, using
   `src/texts.test.ts` as a model. Vitest runs in Node. Avoid importing
   modules that start the runtime. For component tests add `jsdom` and
   `@testing-library/react` as app dev dependencies and start with
   `// @vitest-environment jsdom`.
2. **Try the screen.** Use the [preview and visual check](visual-check.md)
   with realistic synthetic data. Show the actual interaction, including
   how it behaves on a phone. Keep fixture data out of production.
3. **Check real access when agreed.** Follow the installed SDK's
   `local-testing.md` and `migration.md`. The owner signs in in their browser.
   Use dedicated test contexts with synthetic records for writes. For
   shared data try two sessions, a stale edit and a read-only user. With
   multiple sources verify creation and editing separately. Open public
   readers anonymously. For MCP use the
   [development context procedure](assistant-maintained.md#develop-in-a-test-context).
   Keep credentials and browser storage out of chat, notes and logs.
4. **Preserve the person's work.** Keep conflicts and unconfirmed writes
   visible through SDK recovery. Preserve the draft and original destination.
   Never blindly retry a write, switch contexts or clear sessions to hide a
   problem. For installation or offline claims keep the generated worker
   defaults, follow `pwa.md` and check on the target device.

## Leave a useful handoff

Show the phone screenshot and give the exact working link, one action to
try and the expected result. Distinguish sample data from live access.
For example, “Open the preview and tick off Bread. It should move to Bought.
These are examples. We haven't tried saving to your Pod yet. How does that
feel?” Act on feedback and check the revised screen. If a browser or the
owner is unavailable, state which check or decision is still open.

Update existing sections of `NOTES.md` in the owner's language. Keep a
short current summary at the top, with tested versions, how to reopen the
app, data assumptions, recent decisions and gaps. Separate browser, live
Pod and device evidence. Preserve history and mark superseded decisions.
Keep app-specific details there and general choices in the owner section
of `AGENTS.md`. Never record credentials or private samples.

## Publish

Only when requested, follow [Publish the apps](publish.md). First explain
what will become public, including drafts, screenshots and data contracts.
