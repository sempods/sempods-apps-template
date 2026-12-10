import { useRef, useState } from 'react';
import {
  UpdateNotice,
  useCreation,
  useDraftGuard,
  useMessages,
  useSdkLocale,
  type ContextSource,
} from '@sempods/app-sdk/react';
import {
  ActionButton,
  Dialog,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SourceBadge,
} from '@sempods/app-ui';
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
      <ActionButton onPress={openForm}>{t.newNote}</ActionButton>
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
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close(Boolean(title) || captured);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t.newNote}</DialogTitle>
      </DialogHeader>
      <form
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canSubmit) return;
          if (typed !== null) creation.change({ name: typed });
          const result = await creation.create();
          if (result.kind === 'created') created();
          else if (result.kind !== 'not-sent') setTyped(null);
        }}
      >
        <label className="grid gap-1.5">
          {t.title}
          <Input
            required
            value={title}
            disabled={captured}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        {writable.length > 1 || (!destination && writable.length > 0) ? (
          <div className="grid gap-1.5">
            <span>{t.saveIn}</span>
            <Select
              aria-label={t.saveIn}
              value={destination?.iri ?? null}
              isDisabled={captured}
              onChange={(iri) => {
                if (typeof iri === 'string' && iri !== context) {
                  setTyped(title);
                  choose(iri);
                }
              }}
            >
              {/* The kit's destination control: the trigger grows and the
                  options wrap, so a long name stays whole at 375px. */}
              <SelectTrigger className="whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none">
                <SelectValue>
                  {() =>
                    destination ? (
                      <SourceBadge source={destination} />
                    ) : (
                      t.saveIn
                    )
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {writable.map((source) => (
                  <SelectItem
                    key={source.iri}
                    id={source.iri}
                    textValue={source.text}
                    className="*:first:min-w-0 *:first:shrink *:first:whitespace-normal *:first:wrap-anywhere"
                  >
                    {source.text}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          showSource &&
          destination && (
            <div>
              {t.saveIn} <SourceBadge source={destination} />
            </div>
          )
        )}
        {!destination && <p role="status">{t.destinationUnavailable}</p>}
        <UpdateNotice {...creation.notice} />
        <ActionButton type="submit" isDisabled={!canSubmit}>
          {messages.controls.save}
        </ActionButton>
      </form>
    </Dialog>
  );
}
