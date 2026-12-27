# Apps whose data an assistant maintains

For “I'll tell you about our walks, show them on a map” the app can be just
the map. The same applies to a reading page, chart or focused dashboard.
The assistant can maintain records through MCP with separate authorization.
If another system already maintains them, build just the reader.

## Decide what should change

- For a layout or interaction change, edit the app. For “add yesterday's
  walk”, use the existing writer's guide and update the agreed Pod data.
  A content change normally needs no code change or redeploy. A request
  to build a reader never authorizes populating it with real records.
- Confirm audience, destination and visibility. Preview the proposed change
  in everyday words. Keep private drafts, research and public material in
  separately authorized areas. Hiding an item by date, status or a filter
  leaves it accessible to anyone who can read that context. Withdrawing
  from a listing does not erase the record or a shared copy.
- Check [the actual model](data.md#check-the-model-before-reading-or-writing)
  and the live target before each authorized write. Use stable IDs, check
  for an existing item, guard creation against duplicates and use the
  current revision for changes. Preserve unrelated statements, references
  and other languages. If a write conflicts or the result is uncertain,
  read back and compare before proposing another change. Never blindly
  repeat a write or widen grants. Without authorized write access offer
  a draft or local preview.

## Build the reader

Keep the scaffold's navigation and SDK access, loading and retry states. Replace
the mounted editor, creation controls, write hooks and editor routes with the
view the owner needs. For the article example, copy
[ArticleReader.tsx](examples/ArticleReader.tsx) into `src/` and mount it
inside `TargetScreen`. Remove the note fields in `src/note.ts` with the
screens that use them: `src/contract.test.ts` compares every remaining
`fields()` definition with the shapes.

For the [local demo](visual-check.md), remove `src/demo/Notes.tsx` and
`src/NoteRow.tsx` with the editor. In `src/demo/Demo.tsx` replace the
`DemoNotes` import with `import { ArticlePreview } from '../ArticleReader.tsx';`
and render `<ArticlePreview pod={pod} />` in its place. Describe the data as
local examples in both languages. The two screens share the SELECT query
and article list. Only the demo uses `usePodLoad` over one synthetic graph.
Open the examples and check that the night ferry appears and the withdrawn
winter crossing stays hidden. Offer an action that suits the reader, such
as filtering a longer list by topic.

For a public reader of one known context, set `signIn: 'none'` and `preset: { podUrl, contextIri }`
in `createBrowserRuntime`. Remove `contextSelection="on-demand"` from
`SempodsProvider` so it loads that context. A private reader signs in and
requests read access. The writer has its own MCP grant.

- Group by subject IRI. Include subjects with any supported type, ignore
  unfamiliar properties and omit missing optional values. Give an item with
  missing required text a visible fallback.
- Choose text by a documented language order and render it with its language.
  Give multivalued properties a stable order even when triples arrive shuffled.
- Refresh when the reader returns to the tab. `useList` handles this. For a
  custom read, see “Refresh on return” in the installed SDK's `react-authoring.md`.

## Publish the writer's instructions

Every app publishes its
[data contract](data.md#describe-the-data-contract). For a reader it
is the writer's instructions: adapt these three files in `apps/<id>/data/`
and keep private samples and internal test addresses out.

- [shapes.ttl](examples/articles/shapes.ttl) defines open SHACL Core shapes
  with names and descriptions in the app's languages and says that the
  journal only reads articles (`apps:readsShape`). Reuse status IRIs from a
  matching vocabulary. If you define your own, as the journal does, replace
  its example namespace with a stable address you own. Use those IRIs in the
  shapes, examples, guide and reader across deployments.
- [examples.ttl](examples/articles/examples.ttl) supplies synthetic records
  for the preview, tests and development context.
- [guidance.md](examples/articles/guidance.md) tells another assistant, in
  English and in the contract's outline, how to add, change and withdraw a
  record. Give the target for each reader origin or explain how to choose
  the private context. Cover IDs, value lookups, languages, ordering, fields
  to preserve and what withdrawal does. Include the content-check command
  with the public shapes URL and the app's exact published tooling version.

`pnpm run check` validates the examples. `pnpm run build-site` serves the files
under `/<id>/data/`. Writers find the `role:guidance` resource in the
`dct:conformsTo` profile linked from `app.jsonld`.

## Check each write

Read the changed subject back from its source context. For public data run the
published guide's `check-content` command anonymously. For private data,
use an authorized export only if the agreed read scope includes the entire
context. Otherwise verify the changed subject within scope and report
that the full check is outstanding.

For an authorized full export, proceed as follows.

1. Confirm the context with `list_contexts`. Run `SELECT ?s ?p ?o WHERE { ?s ?p ?o }`
   through `sparql_select` with that Pod in `targets` and only that context in
   `context_iri`.
2. Save the complete `head` and `results` document temporarily outside the
   repository. Replace `--pod` and `--context` in the command with
   `--data <file.srj>`. A Turtle export also works. Remove the export afterwards.

The Pod applies its grants on write. The check validates the stored graph
afterward and counts distinct focus nodes. Retry incomplete reads. Empty data
or zero matches fail the check. After deleting the last item intentionally,
verify its absence in the source and reader.

## Develop in a test context

1. Agree on a dedicated test Pod and context. Record how to select them
   under Data without exposing private details. Scope MCP writes and any
   manage grant to that context. Verify it and its grants
   with `list_contexts`. If the connector lacks context administration, the
   owner creates the context and sets sharing in the Pod UI.
2. With the owner's agreement, enable anonymous read for a public reader
   or grant a private reader read access. Load the synthetic examples with fresh
   subject IRIs, preserve references between them and create only if absent.
   Track which subjects this trial creates.
3. Open the reader in a fresh session. Add, change and withdraw a test item
   through MCP. Check each write and its effect on returning to the tab.
4. Even after a partial run, remove only the records this trial created,
   verify cleanup and restore temporary sharing. Record results under Tested.

Without a suitable MCP connection, try the examples in a local preview and
record which live checks are outstanding.
