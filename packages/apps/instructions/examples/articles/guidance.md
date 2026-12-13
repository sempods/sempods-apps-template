# Ferry journal: data guidance

For whoever maintains the journal's articles, usually an assistant through
MCP. The [shapes](shapes.ttl) define every property and the two status
IRIs; the [examples](examples.ttl) show both values on complete articles.

## Status and version

Contract version 1.0.0. Every published article follows it.

## Contexts and addresses

The journal reads `https://pod.example.org/ferries/_system/contexts/journal`
on the Pod `https://pod.example.org/ferries`. It is public. Write only on the
owner's request using your own MCP grant for this context. Mint a fresh
`urn:uuid:<uuid>` for both the resource IRI and `@id` of a new article; it
never changes.

## Read and write

- **Article** (`#Article`): the journal only reads it. Writers create and
  change articles through MCP.

## Lifecycle

- **Add.** Check for an existing article first. Create with
  `if_none_match: "*"`. Set the status to the `#published` term. Tag each
  supplied headline with its original English or German language. Reuse
  keyword spellings from the journal.
- **Change.** Read the subject and keep its IRI. Replace only the requested
  language or value. Use the slot's ETag and re-read on a precondition
  failure.
- **Withdraw.** Replace the status with the IRI
  `https://apps.example.org/journal/data/shapes.ttl#withdrawn`. The article
  leaves the journal listing. Its statements remain public in the Pod.

Write each status as a JSON-LD reference, for example
`{"@id":"https://apps.example.org/journal/data/shapes.ttl#published"}`.

## Extension policy

The shapes are open. Preserve other headlines, keywords and unfamiliar
properties on every change. The journal ignores other types in the context.

## People and rights

The context's sharing decides who may write. The journal records no author.

## Language and order

The reader chooses the display language, then English, then German. Each
language prefers an exact tag, then the first regional tag in lexical order.
For an untagged legacy headline, confirm its language and correct the tag.
Articles sort by displayed headline, then IRI. Keywords sort by text.

## Changes and migration

No migration yet. A changed status set or property needs a new shape and a
mapping here.

## Check

After each write, read back the subject, run the anonymous check and return
to the reader tab to verify the change.

```sh
pnpm dlx @sempods/apps@0.12.0 check-content https://apps.example.org/journal/data/shapes.ttl \
  --pod https://pod.example.org/ferries \
  --context https://pod.example.org/ferries/_system/contexts/journal
```
