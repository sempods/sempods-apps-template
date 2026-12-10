# Maintain the ferry journal

This example reader shows published articles from the `journal` context on
`https://pod.example.org/ferries`. Its context IRI is
`https://pod.example.org/ferries/_system/contexts/journal`. Readers have
public read access. Editing requires the owner's instruction and a separate
MCP write grant for this context.

The [shapes](shapes.ttl) define the properties and status values.
The [examples](examples.ttl) show a bilingual article and a withdrawn one.

- **Add an article.** Look for the article in the journal first. For a new
  subject mint a random UUID as `urn:uuid:<uuid>`. Use it for both the MCP
  resource IRI and JSON-LD `@id`. Create with `if_none_match: "*"`.
  Write the supplied headline in its original language, German or English.
  Add a translation when supplied. Set the status to the untagged string
  `published`. For keywords, look up existing spellings in this context.
- **Change an article.** Read the subject in this context. Keep its IRI
  when its headline changes. For a translation, read all headline values,
  replace only the requested language and use the slot's ETag for the write.
  Preserve other languages, keywords and unfamiliar properties. On a
  precondition failure, read the current values before reconciling the edit.
- **Withdraw an article.** Set its status to `withdrawn` on the same
  subject. This removes it from the journal screen. Its statements remain
  public in the Pod.

The reader takes the headline in the displayed language, then English, then
German. Within each language it prefers the exact tag, then the first
regional variant by tag. Each stored headline needs an English or German
language tag to pass the check. If the reader displays an untagged legacy
headline, confirm its language and correct the tag. The list sorts by the
displayed headline in the reader's language, using the IRI to break ties.
It omits missing keywords and sorts distinct keywords by their text.
It reads articles with status `published` and ignores
unrelated subjects and extra types on an article.

After each write, read back the subject and run the anonymous check.

```sh
pnpm dlx @sempods/apps@0.12.0 check-content https://apps.example.org/journal/data/shapes.ttl \
  --pod https://pod.example.org/ferries \
  --context https://pod.example.org/ferries/_system/contexts/journal
```

Return to the reader tab and verify that the article appears, changes or
disappears as requested.
