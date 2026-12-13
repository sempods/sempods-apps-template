import {
  LoadNotice,
  useAppState,
  useContextSources,
  useMessages,
  usePodList,
  useSdkLocale,
  type ContextSource,
  type PodList,
  type PodListItem,
} from '@sempods/app-sdk/react';
import type { Nav } from '@sempods/app-ui';
import { Dialog } from './Dialog.tsx';
import { NewNote } from './NewNote.tsx';
import { NoteDialog } from './NoteEditor.tsx';
import { note } from './note.ts';
import type { Place } from './places.ts';
import { texts } from './texts.ts';

// Group only for display. Every description keeps its own snapshot and Context.
function bySubject<D>(items: readonly PodListItem<D>[]) {
  const groups = new Map<string, PodListItem<D>[]>();
  for (const item of items) {
    const group = groups.get(item.snapshot.iri);
    if (group) group.push(item);
    else groups.set(item.snapshot.iri, [item]);
  }
  return groups;
}

function ReadNotices<D>({
  list,
  choices,
}: {
  readonly list: PodList<D>;
  readonly choices: ReadonlyMap<string, ContextSource>;
}) {
  return (
    <>
      <LoadNotice state={list.state} reload={list.reload} />
      {list.contexts.map((part) => {
        if (
          !part.problem &&
          part.state.kind !== 'failed' &&
          part.state.kind !== 'unavailable' &&
          part.state.kind !== 'cancelled'
        )
          return null;
        const label = choices.get(part.context)?.label ?? part.name;
        return (
          <section key={part.context} aria-label={label} className="my-2">
            <h2 className="font-medium">{label}</h2>
            <LoadNotice state={part.state} reload={part.retry} />
          </section>
        );
      })}
    </>
  );
}

// Names the source with the SDK's label; `source.tint` (0 to 7) can pick one
// of eight quiet tints of the design system. It never acts: the row or the
// control around it does.
function SourceMark({
  source,
  showLabel,
}: {
  readonly source?: ContextSource;
  readonly showLabel: boolean;
}) {
  const t = useMessages(texts);
  if (!source || (!showLabel && source.writable)) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-sm text-(--sempods-muted)">
      {showLabel && <span className="wrap-anywhere">{source.text}</span>}
      {!source.writable && <span>{t.readOnly}</span>}
    </span>
  );
}

export function OverviewScreen({ nav }: { readonly nav: Nav<Place> }) {
  const t = useMessages(texts);
  const { messages } = useSdkLocale();
  const { activeId } = useAppState();
  // Names the sources without choosing a context, so AppAccess keeps its
  // own chooser for a flow that needs one. Once per screen.
  const named = useContextSources();
  const pod = named.pods.find((entry) => entry.connectionId === activeId);
  const own = named.choices.filter(
    (source) => source.connectionId === activeId,
  );
  const choices = new Map(own.map((source) => [source.iri, source]));
  const showLabel = choices.size > 1;
  const list = usePodList(note);
  const groups = bySubject(list.data?.items ?? []);
  const item = nav.place.kind === 'item' ? nav.place : null;
  const itemSource = item?.context ? choices.get(item.context) : undefined;
  const leave = () => nav.close({ kind: 'start' });
  const chooseSource = item !== null && !item.context;

  return (
    <section className="mt-4 grid gap-3">
      {pod && (
        <div>
          <NewNote podUrl={pod.podUrl} sources={own} />
        </div>
      )}
      {!chooseSource && <ReadNotices list={list} choices={choices} />}
      {pod?.status === 'ready' &&
        list.complete &&
        !groups.size &&
        !list.data?.skipped && (
          <p className="py-4 text-(--sempods-muted)">
            {choices.size ? t.noNotes : messages.noContexts}
          </p>
        )}
      <ul className="divide-y divide-(--sempods-line)">
        {Array.from(groups, ([subject, sources]) => (
          <li key={subject} className="py-1">
            <a
              className="grid min-h-11 content-center gap-1 rounded-(--sempods-radius) p-2 wrap-anywhere hover:bg-(--muted)"
              {...nav.link({
                kind: 'item',
                subject,
                context: sources.length === 1 ? sources[0].context : undefined,
              })}
            >
              <span>{sources[0].snapshot.data.name}</span>
              <span className="flex flex-wrap gap-2 empty:hidden">
                {sources.map(({ context }) => (
                  <SourceMark
                    key={context}
                    source={choices.get(context)}
                    showLabel={showLabel}
                  />
                ))}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {chooseSource && (
        <Dialog title={t.chooseSource} open onRequestClose={leave}>
          <ReadNotices list={list} choices={choices} />
          {list.complete &&
            !list.data?.skipped &&
            !groups.has(item.subject) && <p>{t.missingNote}</p>}
          {groups.get(item.subject)?.map(({ context, snapshot }) => (
            <button
              key={context}
              type="button"
              className="flex min-h-11 w-full flex-wrap items-center gap-2 rounded-(--sempods-radius) p-2 text-start wrap-anywhere hover:bg-(--muted)"
              onClick={() => nav.go({ ...item, context }, { replace: true })}
            >
              {snapshot.data.name}
              <SourceMark source={choices.get(context)} showLabel />
            </button>
          ))}
        </Dialog>
      )}
      <NoteDialog
        texts={{ edit: t.note, name: t.title, text: t.noteText }}
        subject={item?.subject ?? null}
        context={item?.context}
        source={<SourceMark source={itemSource} showLabel={showLabel} />}
        readOnly={!itemSource?.writable}
        leave={leave}
      />
    </section>
  );
}
