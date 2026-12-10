# Apps whose data an assistant maintains

Someone may say “publish this article” or “add this record” to an assistant
and open the app only to read it. Record who maintains the data, who may
read it and which context holds it under Data in the app's `NOTES.md`.

## Build the reader

Use the ordinary app scaffold. Replace its mounted note overview and editor
with a list and a read-only detail screen. Remove the creation dialog, edit
and delete actions, write hooks and unused editor routes. Keep the app's
frame, navigation and SDK loading, access and retry states.

For a public reader, set `signIn: 'none'` and `preset: { podUrl, contextIri }`
in the app's `createBrowserRuntime({ ...runtimeOptions, … })` options.
Use the agreed Pod and exact context for each environment. Remove the
skeleton's `contextSelection="on-demand"` from `SempodsProvider` so it
loads the preset context. Mount the reader inside `TargetScreen`.
For private data keep sign-in and request a read grant
for the app. The writer uses its own MCP connection.

Read the installed SDK's `rdf-values.md` and `react-authoring.md`. Decode
records by subject IRI. Exercise these rules with the contract's examples.

- Keep the item if an optional value is absent. Omit that part of the row
  or use the agreed fallback. Give incomplete required data an explicit
  outcome without losing the rest of the list.
- Choose text by a documented language order, for example displayed
  language, then English, then German, then untagged text. Render the
  selected value with its own language. Resolve ties deterministically.
- RDF property values have no implicit order. Show all relevant values or
  choose by a documented rule. Sort ties by a stable key such as the IRI.
  Test the same graph with its values in a different order.
- Match any supported type on a subject. Ignore unrelated subjects and
  unfamiliar properties. An extra type on an article keeps it an article.
- Refresh when the tab becomes visible again. `useList` already does this.
  For a custom query with `useLoad`, listen for `visibilitychange`, call
  its `reload()` when visible and remove the listener on unmount. Check a
  change made while the tab was hidden.

For a working example, copy [ArticleReader.tsx](examples/ArticleReader.tsx)
into the app's `src/` and mount `<ArticleReader />` inside `TargetScreen`.
It reads the article model below. Its query selects published articles and
orders values before the component chooses a headline and lists the keywords.

## Publish the writer's instructions

Set `"publishDataContract": true` in the app's `app.json` to publish the
contract, whoever maintains the records. Write three files in
`apps/<id>/data/`. Adapt the article example's model, deployment
addresses and tooling version for the owner.

- [shapes.ttl](examples/articles/shapes.ttl) defines the SHACL Core shapes
  targeted at the types this reader uses. Leave shapes open to other
  properties. Give constraints names and descriptions in the app's languages.
- [examples.ttl](examples/articles/examples.ttl) holds synthetic records for
  the preview, tests and a development context.
- [guidance.md](examples/articles/guidance.md) tells another assistant how
  to add, change and withdraw one item. Write it in English. Name the public
  target or explain how the owner selects a private one. Where preview and
  production read different contexts, identify each target by the reader's
  origin. Specify stable IRI
  minting, lookup sources, languages, ordering, status values, what survives
  an update and what withdrawal does to stored data. Include a runnable
  content check with the published shapes URL. Pin the tooling in the
  command to the published version the app uses, including its prerelease
  suffix when applicable. Keep credentials, private
  samples and internal test addresses out of the three public files.

`pnpm run check` validates the examples locally. `pnpm run build-site`
publishes the three files under `/<id>/data/`. Follow the app page's
`app.jsonld` link to its `dct:conformsTo` profile. The resources with roles
`guidance`, `validation` and `example` link to everything a writer needs.
The owner's request and the Pod's grants determine which changes it may make.

## Check each write

Read the changed item back from its source context. For public data run
the guide's `check-content` command anonymously, even when the assistant
has a grant. For private data, confirm the context is readable with
`list_contexts` on the agreed Pod. Use MCP `sparql_select` with that Pod
in `targets` and that context alone in `context_iri` to read
`SELECT ?s ?p ?o WHERE { ?s ?p ?o }`. Save that Pod's complete SPARQL
Results JSON document (`head` and `results`) to a temporary `.srj` file
outside the repository. Run the same command with `--data <file.srj>` in
place of `--pod` and `--context`, then remove the export. A Turtle export
also works with `--data <file.ttl>`. Repeat a failed or truncated read.

The check reports the number of distinct focus nodes it validated. Empty
data and data outside all active shapes give a diagnostic and a nonzero
exit status. If deletion of the last record was intended, verify its
absence in the source context and reader. The Pod accepts writes
independently of the reader's shapes.

## Develop in a test context

1. Agree on a dedicated development context in a test Pod. Record both
   addresses under Data. The owner connects that context to MCP with read
   and write access for fixtures. Limit any manage grant to the development
   context. Keep real data outside this exercise.
2. Check the connector's available tools. Use `list_contexts` on the
   selected Pod to verify the exact context and grants before writing.
   If context administration is available, set up the agreed development
   context and give the app the access it needs. With only data tools, the
   owner creates the context and sets sharing in the Pod UI. Give public
   readers anonymous read access there. For private readers grant the
   app's own identity read access. Keep the assistant's credentials in MCP.
3. Load the contract's synthetic examples into that context. Use fresh test
   IRIs, preserve references between examples and create only if absent.
   Track the subjects actually created. Run the app against the development
   target and verify its access from a fresh browser session. Add, change
   and withdraw a test item through MCP, run the content check after each
   change and verify the corresponding reader state on returning to the tab.
4. Remove only the synthetic records created for this trial, including
   after a partial run. Verify cleanup and restore any temporary sharing
   agreed for the trial. Record results and outstanding cleanup under Tested.

Without a suitable MCP connection, you can build a local preview using
the synthetic examples. Record outstanding live reads, grants, writes and
cleanup under Tested.
