import { useEffect, useState } from 'react';
import {
  LoadNotice,
  useMessages,
  usePodLoad,
  useSdkLocale,
} from '@sempods/app-sdk/react';
import type { BoundPod } from '@sempods/app-sdk';
import type { NavLinkProps } from '@sempods/app-ui';
import type { DraftOf } from '@sempods/client-sdk/edit';
import { NoteFields } from '../NoteEditor.tsx';
import { NoteRow } from '../NoteRow.tsx';
import { note } from '../note.ts';
import { places } from '../places.ts';
import { app } from '../sempods.generated.ts';
import { texts } from '../texts.ts';
import { context, demoAddress, scenario } from './pod.ts';

const home = demoAddress(app.basePath);
type Draft = DraftOf<typeof note>;

// The starter uses one synthetic graph. Read whole subjects and apply the
// live editor's mapping. A reader can pass its own query to usePodLoad.
async function read(pod: BoundPod, signal: AbortSignal) {
  const result = await pod.sparql.construct(
    `CONSTRUCT { ?s ?p ?o } WHERE { ?s a <${note.type}> . ?s ?p ?o }`,
    { signal },
  );
  if (result.kind !== 'ok') return result;
  const notes = new Map<string, Draft>();
  for (const record of result.body) {
    const id = record['@id'];
    if (typeof id !== 'string') continue;
    const draft = note.read(record);
    if (scenario === 'sparse' && draft.text) continue;
    notes.set(id, draft);
    if (scenario === 'many') {
      for (let n = 1; n <= 30; n++)
        notes.set(`${id}/${n}`, { ...draft, name: `${draft.name} — ${draft.name} (${n})` });
    }
  }
  return { kind: 'ok' as const, body: notes };
}

// useNav needs the live app's provider. Reuse its addresses here
// without starting a session. A link opened in a new tab stays in the demo.
function selected() {
  const { place } = places.parse(location.pathname, location.search);
  return place.kind === 'item' ? place.subject : null;
}

const action = 'min-h-11 rounded-(--sempods-radius) bg-(--primary) px-4 font-medium text-(--primary-foreground) disabled:opacity-50';

export function DemoNotes({ pod }: { readonly pod: BoundPod }) {
  const t = useMessages(texts);
  const { messages } = useSdkLocale();
  const { state, reload } = usePodLoad(pod, read);
  // Only this page knows the changes. There is no write path or import.
  const [edits, setEdits] = useState(new Map<string, Draft>());
  const [subject, setSubject] = useState(selected);
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    function follow() {
      setSubject(selected());
      setDraft(null);
    }
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);

  function link(id: string): NavLinkProps {
    const path = places.format({ kind: 'item', subject: id, context });
    const href = demoAddress(path);
    return {
      href,
      onClick(event) {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        history.pushState(null, '', href);
        setSubject(id);
      },
    };
  }
  function close() {
    if (subject) history.replaceState(null, '', home);
    setSubject(null);
    setDraft(null);
  }
  if (state.kind !== 'ready') return <LoadNotice state={state} reload={reload} />;
  const notes = new Map([...state.data, ...edits]);
  const current = draft ?? (subject && notes.get(subject));
  if (current) {
    const name = current.name.trim();
    return (
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name) return;
          const id = subject ?? 'urn:uuid:' + crypto.randomUUID();
          const text = current.text?.trim() || null;
          setEdits(new Map(edits).set(id, { name, text }));
          close();
        }}
      >
        <h2 className="text-xl font-medium">{subject ? t.note : t.newNote}</h2>
        <NoteFields
          texts={{ name: t.title, text: t.noteText }}
          draft={current}
          change={setDraft}
        />
        <div className="flex gap-4">
          <button type="submit" className={action} disabled={!name}>
            {messages.controls.save}
          </button>
          <button type="button" onClick={close}>{messages.controls.cancel}</button>
        </div>
      </form>
    );
  }
  if (subject) return (
    <p>{t.notFoundText} <a className="underline" href={home}>{t.toStart}</a></p>
  );
  return (
    <>
      <div>
        <button className={action} onClick={() => setDraft({ name: '', text: null })}>
          {t.newNote}
        </button>
      </div>
      <ul className="divide-y divide-(--sempods-line)">
        {Array.from(notes, ([id, item]) => (
          <NoteRow key={id} link={link(id)} name={item.name} />
        ))}
      </ul>
    </>
  );
}
