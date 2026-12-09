// A single-context example for a collection of note cards. When each area is a separate
// list, mount <CollectionScreen nav={nav} /> inside TargetScreen in place of
// OverviewScreen, with ContextSwitch in the header. For an overview, adapt
// this layout and keep OverviewScreen's reads and source-bound writes.
import { useRef } from 'react';
import {
  LoadNotice,
  RemoveButton,
  UnresolvedNotices,
  UpdateNotice,
  useAppState,
  useCreation,
  useFieldUpdate,
  useList,
  useMessages,
  useWorkflowAccess,
} from '@sempods/app-sdk/react';
import {
  ActionButton,
  Input,
  type Nav,
} from '@sempods/app-ui';
import { PlusIcon } from 'lucide-react';
import type { Place } from '../places.ts';
import { note } from './note.ts';
import { NoteDialog } from './NoteEditor.tsx';

// In an app these belong in src/texts.ts.
const en = {
  empty: 'No notes yet. Give the first one a title above.',
  emptyReadOnly: 'No notes in this collection.',
  remove: (name: string) => `Delete: ${name}`,
  edit: 'Edit note',
  name: 'Title',
  text: 'Text',
  newNote: 'Title of a new note',
  add: 'Add note',
};
const collectionTexts: { readonly en: typeof en; readonly de: typeof en } = {
  en,
  de: {
    empty: 'Noch keine Notizen. Gib der ersten oben einen Titel.',
    emptyReadOnly: 'Keine Notizen in dieser Sammlung.',
    remove: (name) => `Löschen: ${name}`,
      edit: 'Notiz bearbeiten',
    name: 'Titel',
    text: 'Text',
    newNote: 'Titel einer neuen Notiz',
    add: 'Notiz hinzufügen',
  },
};

export function CollectionScreen({ nav }: { readonly nav: Nav<Place> }) {
  const t = useMessages(collectionTexts);
  // A collection that can only be read gets no input and no invitation to add.
  const { write } = useWorkflowAccess();
  const { view } = useAppState();
  const list = useList(note);
  const items = list.data?.items;
  const mutate = useFieldUpdate(note);
  const creation = useCreation(note, {
    initial: { name: '', text: null },
    collection: 'notes',
  });
  const input = useRef<HTMLInputElement>(null);
  if (!view) return null;
  const { place } = nav;
  // A link names the Context the collection reads, so the address keeps it.
  const notePlace = (subject: string): Place => ({
    kind: 'item',
    subject,
    context: view.contextIri,
  });

  return (
    <div className="mt-4 grid gap-4">
      {write && (
        // The primary action above the cards: a title is enough to start a
        // note; its text follows in the note's dialog.
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            input.current?.focus();
            if (creation.canCreate) void creation.create();
          }}
        >
          {/* Focus and pending typing as in ListScreen.tsx: not readOnly,
              which closes a phone's keyboard. */}
          <Input
            ref={input}
            className="h-11 flex-1"
            aria-label={t.newNote}
            placeholder={t.newNote}
            value={creation.draft.name}
            disabled={!creation.canEdit && !creation.busy}
            onChange={(event) => {
              if (!creation.busy) creation.change({ name: event.target.value });
            }}
          />
          <ActionButton
            type="submit"
            shape="round-sm"
            label={t.add}
            isDisabled={!creation.canCreate}
            preventFocusOnPress
          >
            <PlusIcon />
          </ActionButton>
        </form>
      )}
      <UpdateNotice {...creation.notice} quiet />
      <LoadNotice {...list} />
      {(list.state.kind === 'ready' || list.state.kind === 'loading') &&
        items?.length === 0 &&
        list.data?.skipped === 0 && (
          <p className="py-6 text-muted-foreground">
            {write ? t.empty : t.emptyReadOnly}
          </p>
        )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {items?.map((entry) => {
          const card = mutate.for(entry);
          return (
            <li
              key={entry.iri}
              className="flex min-h-28 flex-col rounded-xl border bg-card text-card-foreground"
            >
              {/* The note's own address: a plain click opens its dialog. */}
              <a
                {...nav.link(notePlace(entry.iri))}
                className="grid flex-1 content-start gap-1 rounded-t-xl p-4 wrap-anywhere hover:bg-muted"
              >
                <span className="font-medium">{card.data.name}</span>
                {card.data.text && (
                  <span className="line-clamp-3 text-sm text-muted-foreground">
                    {card.data.text}
                  </span>
                )}
              </a>
              {/* A notice takes the card's full width above Delete. */}
              <div className="flex flex-wrap items-center justify-end gap-1 px-2 pb-2">
                <div className="basis-full px-2 empty:hidden">
                  <UpdateNotice {...card.notice} quiet />
                </div>
                <RemoveButton
                  disabled={!card.canMutate}
                  onRemove={card.remove}
                  label={t.remove(card.data.name)}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <UnresolvedNotices of={mutate} shown={items} />
      <NoteDialog
        texts={t}
        subject={place.kind === 'item' ? place.subject : null}
        context={(place.kind === 'item' && place.context) || view.contextIri}
        leave={() => {
          nav.close({ kind: 'start' });
          void list.reload();
        }}
      />
    </div>
  );
}
