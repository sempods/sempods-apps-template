# Let visitors explore a public collection

## Decide with the owner

Consider this when discussing a public audience or adding a public collection.
Read the app's `NOTES.md` first. Think of one question the screen leaves
open. For a programme, “Visitors could ask their browser AI which upcoming
concerts match their taste. Would you like that for the public programme?”
For a photo archive, someone might trace an image back to its photographer.
Speak the owner's language. Skip the offer for a simple contact page, a
personal dashboard, an internal queue or an unrelated repair.

- Explain the reach before enabling anything. A supporting browser's AI can
  explore **everything anyone can read anonymously in each selected Pod**,
  even in other contexts, including records filtered out by the page. A
  profile explains a context. It cannot narrow access. Check drafts,
  embargoes, withdrawn records and other collections with the owner. If a
  draft is anonymously readable, hiding it or leaving the tools off cannot
  make it private. Keep uncertain Pods out. Never change grants as part of this.
- If the owner already asked for this and the public scope is settled,
  implement it directly. Otherwise wait for agreement. Keep building the
  ordinary reader either way. Ask only what changes the decision. Writing,
  your own MCP connection and permission to inspect real records are
  [separate decisions](data.md#optionally-inspect-existing-data-through-mcp).
- Record yes, no or later, the scope and why under Data in `NOTES.md`.
  Respect it across sessions. Reconsider only on request or a relevant
  change to the audience, sources or purpose. An update alone changes
  nothing. With no agreement, leave the declaration, integration and
  invitation out.

## Declare once

Read “Public screens and WebMCP” in
`node_modules/@sempods/app-sdk/docs/react-authoring.md` and the installed
types. For a plain site see “Standalone WebMCP” in
`node_modules/@sempods/app-sdk/docs/ai-app-builder.md`. If these are
missing, keep the reader working and follow the [update guide](../skills/update/SKILL.md)
before using newer APIs. Add `@sempods/web-mcp` to the participating app's
dependencies at the exact installed `@sempods/app-sdk` version.

In `apps/<id>/app.json` add only approved public sources. Here the first
entry alone is enough for the journal. Keep the second only if the owner
also agreed to explore that independent Pod.

```json
{
  "webMcp": {
    "publicSources": [
      {
        "pod": "https://sempods.org/fundstueck",
        "context": "https://sempods.org/fundstueck/_system/contexts/main",
        "profile": "self"
      },
      { "pod": "https://sempods.org/aaltra" }
    ]
  }
}
```

Use one canonical HTTPS base per Pod without a trailing slash, credentials,
query or fragment. Give a context below that Pod's `/_system/contexts/` and
`"self"` together. Use the exact context path, such as `events/public` or
`grüße`, without percent-encoding. For anonymous exploration without field
meanings, give just `pod`. Never infer intent from a preset, shapes, listing, grants,
sign-in or a visitor's selection. Do not copy private URLs into the config.
Run `pnpm run regenerate` and restart development after changing the
declaration or contract version.

## Connect the public screen

Use the generated `publicSources` for a fixed public preset as well as
the reader's own publication checks. For the example above, create one
reader in the browser entry and call the hook on the public screen.
Adapt this fragment to your screen's canonical URL, language and selection.

```tsx
import { useWebMcpView } from '@sempods/app-sdk/react';
import { createWebMcp } from '@sempods/web-mcp';
import { getPublicReading, publicSources } from './sempods.generated.ts';

const [journal] = publicSources;
export const source = { podUrl: journal.pod, contextIri: journal.context };
const reading = getPublicReading();
const reader = reading && createWebMcp({ publicPods: reading.publicPods });

export function useJournalTools(screen: {
  publicAndReady: boolean;
  canonicalUrl: string;
  article?: string;
}) {
  useWebMcpView({
    reader,
    enabled: screen.publicAndReady,
    url: screen.canonicalUrl,
    source,
    resource: screen.article,
    shape: screen.article ? '#Article' : null,
    ...(reading && { shapesUrl: reading.shapesUrl }),
  });
}
```

Keep the hook disabled while loading and on editorial, demo, preview or
personal screens. Site previews omit the bindings and public description
extension. Never pass session state, route parameters or an unchecked
address bar URL. Supply the actual published resource and matching shape,
even when two record types share one interpretation. Clear the selection
on Back. For an unprofiled source use its declared Pod string and `shape:
null`. Do not fall back to another source's profile.

Navigation is optional. Only supply `showResource` if the app can check
the selected Pod and resource, verify current publication and display
eligibility, check cancellation and open its own route safely. Follow the
SDK example. A read may find a record that the app should never open.

Ask separately before adding an invitation. If wanted, translate it with
the app, for example “Frag deine Browser-KI, welches Konzert zu dir passt.”
Show it only on a supported public screen. Leave the normal controls
available. No chat box, account or model key is required.

## What gets published

On a deep link the HTML points to `app.jsonld` before scripts run.
Each experimental `reading:publicSource` associates a Pod and its public
MCP endpoint. A profiled entry links its context, guidance, generated
`data/reading.json` and `app.jsonld#data`, the contract with its version
and Turtle links. Keep the [resource's JSON-LD](public-pages.md) separate.
Every app still publishes its [data contract](data.md#describe-the-data-contract)
independently.

The JSON projection uses the SDK's `ReadingProfile` format. `url` is the
absolute `data/shapes.ttl` URL. `version` comes from `owl:versionInfo`.
Only active local named `sh:NodeShape`s explicitly in `apps:readsShape`
contribute. It includes `sh:targetClass`, direct active `sh:property`
fields, and one `sh:name` and `sh:description` per supplied language
(empty key for untagged text). Keep these public and descriptive.
A direct `sh:node` links to another included read shape. Complex paths,
multiple paths or ambiguous next shapes fail the build. Use a single
predicate IRI per field. Constraints, external definitions, examples,
editorial guidance, inactive and write-only shapes are outside this
projection. The build never follows a remote shape. A self profile needs
at least one local read shape.

A plain website can select that exact Pod, context and profile from a
trusted deployment, then supply the linked JSON to the standalone SDK's
`loadProfile`. Fix the URL, expected shapes URL and version in site
configuration. Fetch lazily with the supplied signal, omitted credentials
and redirects disabled. Reject mismatches and retry failed or aborted
loads. Never follow a URL supplied by an agent.

## Verify with synthetic records

1. Run `pnpm run check`. Open a shared record URL with JavaScript disabled
   in development and on the built site. Follow the alternate link. Check
   the deployment origin, fields, version, guidance and public CORS headers.
   Run `pnpm run check-deployment` after an agreed rollout.
2. With a supporting browser, ask the chosen question. Check the current
   resource and language with `describe_view`, field meanings with
   `describe_pod` and a second Pod separately. Check a publication change,
   navigation, Back and cleanup. Keep real records out of tests.
3. Without browser AI the same screen must still work. Check that previews
   and private views register nothing. After refusal or removal, verify
   no source extension, reading file, invitation or tool requests. Remove
   the hook and optional dependency when no longer used, remove `webMcp`
   and regenerate. Record what you could actually verify in `NOTES.md`.
