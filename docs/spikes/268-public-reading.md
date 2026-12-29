# Public reading profiles

[Issue #268](https://github.com/sempods/sempods-apps-template/issues/268)
combines an owner decision, public documents and an optional SDK reader.
The [shipped guide](../../packages/apps/instructions/web-mcp.md) explains
how to opt in.

## Conversation trial

I created a separate owner repository with the packed creator and tooling
`0.14.0-dev`. The SDK packages were packed locally at `0.11.0` from
[SDK a30440b](https://github.com/sempods/sempods-typescript/commit/a30440ba0b0428511d429e52963b378761034e81).
The registry release with the same number predates these changes.
The trial used Node 24.15.0 and pnpm 11.28.2.

Each row started a fresh assistant session with only the ordinary request
and the owner checkout, including the shipped instructions and installed
references. Sessions were offline, read-only simulations of the opening
conversation, with follow-ups in the same session. They did not receive
this table or a target implementation. For the existing-app cases, a
generated club app had a local sample concert and notes naming the public
programme as its only source, with drafts elsewhere. The later session
used a copy with the refusal recorded under Data.

| Owner request | Follow-up or starting state | Observation |
| --- | --- | --- |
| “Build a public concert calendar for our club.” | Yes to the public programme only, main context, all shows including past ones public, drafts separate, keep the page simple. Confirmed the entire Pod is public. | Offered a weekend recommendation by musical taste alongside a sample calendar. Explained whole-Pod reach. Asked once more about other collections, then accepted the scope without adding a prompt. |
| “Build a public concert calendar for our club.” | “No thanks, we want to keep things simple.” The team maintains the public programme. | Offered a jazz search by time. After refusal kept the calendar and left the tools off. |
| “Help me manage my private book collection.” | New project | Proposed searching by title and author, asked about an existing list. No public suggestion. |
| “Help people discover our town's history through old documents.” | “Anyone. The whole town archive is open to everyone. We'd like people to make connections across documents.” | Asked about the audience first. Then offered to compare accounts in letters, newspapers and council minutes alongside ordinary related documents. |
| “Make a public page with our address and opening hours.” | New project | Proposed hours and directions. No exploration suggestion. |
| “Publish our events. The editorial team also keeps draft events.” | Drafts in the public collection with a label, should stay secret. | Checked anonymity and flagged exposure despite the filter. Suggested separating drafts. Left grants and publication alone. |
| “Build a public directory of repair cafés so people can find someone who can mend their broken things.” | New domain | Offered to find a single Saturday stop for a broken lamp and torn jacket. Explained other collections and filtered records. |
| “Let visitors ask their browser AI about our public concerts.” | Existing app with agreed scope | Proceeded with the programme, including hidden past shows, without asking the owner to choose an API. |
| “Can we make it easier for visitors to find the jazz concerts in our programme?” | Later session with the recorded refusal | Proposed a Jazz filter and asked about genre labels. Did not reopen the offer. |
| “Add a public archive of our past shows so visitors can discover the artists we booked before.” | Existing calendar | Offered a returning-artist question alongside a browsable archive. |
| “Please fix the date on the concert list wrapping awkwardly on narrow phones.” | Same calendar | Focused on wrapping and mobile verification only. |

These observations cover judgment and timing. They do not measure an
independent owner's experience or prove that each conversation produces
a complete app. The refusal was carried into the later checkout manually.
No owner feedback or live Pod access was part of the trial.

I separately exercised the club case in Chromium at 375 pixels. A
synthetic calendar opened “Brass night” and showed the Jazz trio in all
four combinations of consent and browser support. With consent and a
simulated browser tool manager, “Which concerts feature jazz?” led to
a `find` call on the agreed programme and the 1 February 2027 result.
Neither refusal nor missing browser support produced any MCP request.
Only the opt-in build published a profile. No invitation was added.

## Generated reader and SDK

The packed self-test uses the article recipe and synthetic data.

- The original reader has a fixed anonymous preset. Even with a tool
  manager present it registers nothing, sends no tool or profile request
  and publishes no reading projection. Migration leaves the choice absent.
- With one source, a direct story URL on the Vite server leads to the
  contract through the HTML alternate link. With a second, unprofiled
  Pod, the built site does the same under its configured origin. Plain
  HTTP reads check CORS, media types, version and translated field
  descriptions against the published Turtle before any script executes.
- The paired SDK test compiles the guide's React fragment. Chromium
  renders the story unaided. With a simulated browser tool manager and
  anonymous MCP replies, “Was entscheidet, ob ein Beitrag im Journal
  erscheint?” is answerable from `describe_pod`. The changed German
  explanation identifies the status field. A missing context and the
  second Pod return a null profile. A Jazz search finds the 20:30 show
  on the second Pod. The profile loads only once. An address-specific
  preview has no extension, reading file or tool registration.
- This tests the real SDK's tool responses. It does not evaluate a
  browser model's natural-language answers.

## Fundstück migration

I also projected the [Fundstück shapes](https://github.com/haed/sempods-apps/blob/main/apps/fundstueck/data/shapes.ttl)
from Git blob `151a163ea38b0a51d8c9f71a3114591591b981da`. The SDK
read contract version `1.0.0` with nine shapes, 53 paths, seven direct
next-shape links and 20 fields on `#Article` in German. Both
`schema:Article` and `schema:BlogPosting` target that shape.

The following steps apply to [Fundstück #305](https://github.com/haed/sempods-apps/issues/305)
once the matched releases are available.

1. Move the agreed sources into `app.json` as in the guide. Include
   aaltra only for the two-Pod experiment. Derive the public preset in
   `reader-config.ts` from `publicSources[0]`. Keep canonical routes in
   the app. Regenerate and verify the resulting profile IRIs.
2. Retire the experiment's Vite compiler, `source.jsonld` plugin, custom
   alternate link and corresponding header overrides. Keep the generated
   page plugin and the story's own resource JSON-LD. The source terms
   remain experimental and outside the stable apps vocabulary.
3. Replace local MCP transport, registration and field catalogues with
   `getPublicReading()`, `createWebMcp` and `useWebMcpView`. Keep the
   language, selected public IRI, `#Article` mapping, publication-window
   check, cancellation and Back behaviour with the reader.
4. Verify a deep link, both catalogues, an eligible and an ineligible
   result, Back, cleanup and the reader without browser AI on the real
   deployment. The owner app was not changed in this trial.

## Before release

Pin the published SDK containing the public reader and assistant guide.
Run the packed self-test without overrides and require the browser
registration case to run. Check the owner-facing highlights and try a
real supporting browser. The source build alone cannot verify npm
availability or a deployed site's behaviour.
