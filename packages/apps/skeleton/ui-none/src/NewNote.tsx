import { useRef, useState } from 'react';
import {
  UpdateNotice,
  useCreation,
  useDraftGuard,
  useMessages,
  useSdkLocale,
  type ContextSource,
} from '@sempods/app-sdk/react';
import { Dialog } from './Dialog.tsx';
import { note } from './note.ts';
import { app } from './sempods.generated.ts';
import { texts } from './texts.ts';

/** `sources`: the active Pod's contexts from the overview's `useContextSources`. */
export function NewNote({
  podUrl,
  sources,
}: {
  readonly podUrl: string;
  readonly sources: readonly ContextSource[];
}) {
  const t = useMessages(texts);
  const key = `${app.id}:save-in:${podUrl}`;
  const lastUsed = useRef<string | null>(null);
  const writable = sources.filter((source) => source.writable);
  const [form, setForm] = useState<{ context: string; open: boolean } | null>(
    null,
  );
  if (!writable.length && !form) return null;

  function openForm() {
    if (form) {
      setForm({ ...form, open: true });
      return;
    }
    // Another tab may have saved since this screen opened.
    let preferred = lastUsed.current;
    try {
      preferred = localStorage.getItem(key) ?? preferred;
    } catch {
      /* Storage is optional. */
    }
    const destination =
      writable.find((source) => source.iri === preferred) ?? writable[0];
    if (destination) setForm({ context: destination.iri, open: true });
  }

  return (
    <>
      <button type="button" className="app-button" onClick={openForm}>
        {t.newNote}
      </button>
      {form && (
        <NewNoteDialog
          open={form.open}
          context={form.context}
          writable={writable}
          showSource={sources.length > 1}
          choose={(context) => setForm({ context, open: true })}
          close={(keepDraft) =>
            setForm(keepDraft ? { ...form, open: false } : null)
          }
          created={() => {
            lastUsed.current = form.context;
            try {
              localStorage.setItem(key, form.context);
            } catch {
              /* Remember for this session. */
            }
            setForm(null);
          }}
        />
      )}
    </>
  );
}

function NewNoteDialog({
  open,
  context,
  writable,
  showSource,
  choose,
  close,
  created,
}: {
  readonly open: boolean;
  readonly context: string;
  readonly writable: readonly ContextSource[];
  readonly showSource: boolean;
  readonly choose: (context: string) => void;
  readonly close: (keepDraft: boolean) => void;
  readonly created: () => void;
}) {
  const t = useMessages(texts);
  const { messages } = useSdkLocale();
  const destination = writable.find((source) => source.iri === context);
  const creation = useCreation(note, {
    context,
    collection: 'notes',
    initial: { name: '', text: null },
  });
  // The title can move with an explicit destination choice until submission.
  // From submit through recovery the SDK owns the captured draft and IRI.
  const [typed, setTyped] = useState<string | null>(null);
  const title = typed ?? creation.draft.name;
  useDraftGuard(Boolean(typed), () => setTyped(null), 'explicit');
  const captured =
    creation.busy || (!creation.canEdit && Boolean(creation.draft.name));
  const canSubmit =
    destination &&
    title.trim() &&
    !creation.busy &&
    (typed === null ? creation.canCreate : creation.canEdit);

  return (
    <Dialog
      title={t.newNote}
      open={open}
      onRequestClose={() => close(Boolean(title) || captured)}
    >
      <form
        className="grid grid-cols-[minmax(0,1fr)] gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canSubmit) return;
          if (typed !== null) creation.change({ name: typed });
          const result = await creation.create();
          if (result.kind === 'created') created();
          else if (result.kind !== 'not-sent') setTyped(null);
        }}
      >
        <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {t.title}
          <input
            className="app-field"
            required
            value={title}
            disabled={captured}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        {writable.length > 1 || (!destination && writable.length > 0) ? (
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {t.saveIn}
            {/* The destination control: the design system's select can show
                each source's label and tint (source.tint). It keeps to the
                dialog's width; the full name wraps below it. */}
            <select
              className="app-field w-full min-w-0 truncate"
              value={destination?.iri ?? ''}
              disabled={captured}
              onChange={(event) => {
                const iri = event.target.value;
                if (iri && iri !== context) {
                  setTyped(title);
                  choose(iri);
                }
              }}
            >
              {!destination && <option value="">{t.saveIn}</option>}
              {writable.map((source) => (
                <option key={source.iri} value={source.iri}>
                  {source.text}
                </option>
              ))}
            </select>
            {destination && (
              <span aria-hidden="true" className="text-sm wrap-anywhere text-(--sempods-muted)">
                {destination.text}
              </span>
            )}
          </label>
        ) : (
          showSource &&
          destination && (
            <div className="wrap-anywhere">
              {t.saveIn} {destination.text}
            </div>
          )
        )}
        {!destination && <p role="status">{t.destinationUnavailable}</p>}
        <UpdateNotice {...creation.notice} />
        <button type="submit" className="app-button" disabled={!canSubmit}>
          {messages.controls.save}
        </button>
      </form>
    </Dialog>
  );
}
