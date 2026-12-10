# Maintain the ferry journal

The journal reads `https://pod.example.org/ferries/_system/contexts/journal`
on the Pod `https://pod.example.org/ferries`. It is public. Write only on the
owner's request using your own MCP grant for this context.

The [shapes](shapes.ttl) define the two status IRIs. Write each status as a
JSON-LD reference, for example
`{"@id":"https://apps.example.org/journal/data/shapes.ttl#published"}`.
The [examples](examples.ttl) show both values on complete articles.

- **Add.** Check for an existing article first. Mint a fresh `urn:uuid:<uuid>`
  for both the resource IRI and `@id`. Create with `if_none_match: "*"`.
  Set the status to the `#published` term above. Tag each supplied headline
  with its original English or German language. Reuse keyword spellings from
  the journal.
- **Change.** Read the subject and keep its IRI. Replace only the requested
  language or value, preserving other headlines, keywords and unfamiliar
  properties. Use the slot's ETag and re-read on a precondition failure.
- **Withdraw.** Replace the status with the IRI
  `https://apps.example.org/journal/data/shapes.ttl#withdrawn`. The article
  leaves the journal listing. Its statements remain public in the Pod.

The reader chooses the display language, then English, then German. Each
language prefers an exact tag, then the first regional tag in lexical order.
For an untagged legacy headline, confirm its language and correct the tag.
Articles sort by displayed headline, then IRI. Keywords sort by text.

After each write, read back the subject, run the anonymous check and return
to the reader tab to verify the change.

```sh
pnpm dlx @sempods/apps@0.12.0 check-content https://apps.example.org/journal/data/shapes.ttl \
  --pod https://pod.example.org/ferries \
  --context https://pod.example.org/ferries/_system/contexts/journal
```
