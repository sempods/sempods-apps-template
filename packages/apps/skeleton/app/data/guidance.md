# __APP_TITLE__: data guidance

For anyone who builds another app on the same data, and for their
assistant. [shapes.ttl](shapes.ttl) defines every type and property;
[examples.ttl](examples.ttl) shows complete synthetic records. This guide
covers what the shapes cannot say.

## Status and version

Contract version 1.0.0, the `owl:versionInfo` of the shapes. It describes
what the app stores today. Pods may hold records written by an earlier
version; the section on changes says how they differ.

## Contexts and addresses

The app reads every context the person shares with it on their Pod and
shows them together. It creates a note in the context the person chooses
and changes a note in the context it came from; a subject described in
several contexts shows once, and each description is changed where it is.
A new note gets a fresh subject IRI `{pod}/notes/{uuid}` that never
changes. The contract describes one context's data; a note refers to no
other record.

## Read and write

- **Note** (`#Note`): read and written. The app lists every subject typed
  `schema:NoteDigitalDocument` and edits its title and text.

## Lifecycle

- **Create.** Type, title and, if given, text in one new resource.
- **Change.** Only the title or the text changes; the subject IRI stays.
  Saving the text empty removes it.
- **Delete.** Removes the note's resource from its context. Nothing else
  refers to it.

## Extension policy

The shapes are open. The app keeps properties and types it does not know
when it saves a note, and it ignores resources of other types in the same
context. Another app may add properties to a note; it must not change the
meaning of the ones the shapes define.

## People and rights

Who may read, change or delete a note is decided by the person's sharing
settings on their Pod, not by the app. A note records no author or owner.

## Language and order

Title and text are untagged strings (`xsd:string`): the app neither writes
nor expects a language tag. No order is stored; the app shows notes in the
order it reads them.

## Changes and migration

Adding an optional property is compatible and raises the minor version. A
renamed property, a changed meaning or a new required value needs a new
shape with its own IRI, a new major version and a migration note here that
maps the old records to the new shape. The old shape stays published; once
the app no longer reads it, it is marked `sh:deactivated true`.

No migration yet.

## Check

Validate one context's data against these shapes, with the address of the
folder this guide is published in as `<address>`:

```sh
pnpm dlx @sempods/apps check-content <address>/shapes.ttl --pod <pod> --context <context>
```

An export of the context works too: `--data <file.ttl or file.srj>` in
place of `--pod` and `--context`.
