import {
  LoadNotice,
  useAppState,
  useMessages,
  usePodContexts,
  usePodList,
  useSdkLocale,
  type PodContextChoice,
  type PodList,
  type PodListItem,
} from '@sempods/app-sdk/react';
import { ActionButton, ScreenDialog, type Nav } from '@sempods/app-ui';
import { SourceBadge } from './examples/SourceBadge.tsx';
import { NewNote } from './NewNote.tsx';
import { note } from './examples/note.ts';
import { NoteDialog } from './examples/NoteEditor.tsx';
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
  readonly choices: ReadonlyMap<string, PodContextChoice>;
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

function SourceMark({
  choice,
  showLabel,
}: {
  readonly choice?: PodContextChoice;
  readonly showLabel: boolean;
}) {
  const t = useMessages(texts);
  if (!choice || (!showLabel && choice.writable)) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      {showLabel && <SourceBadge choice={choice} />}
      {!choice.writable && <span>{t.readOnly}</span>}
    </span>
  );
}

export function OverviewScreen({ nav }: { readonly nav: Nav<Place> }) {
  const t = useMessages(texts);
  const { messages } = useSdkLocale();
  const { activeId } = useAppState();
  const { pods } = usePodContexts();
  const pod = pods.find((entry) => entry.connectionId === activeId);
  const choices = new Map(pod?.choices.map((choice) => [choice.iri, choice]));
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
          <NewNote pod={pod} />
        </div>
      )}
      <ReadNotices list={list} choices={choices} />
      {pod?.status === 'ready' &&
        list.complete &&
        !groups.size &&
        !list.data?.skipped && (
          <p className="py-4 text-muted-foreground">
            {choices.size ? t.noNotes : messages.noContexts}
          </p>
        )}
      <ul className="divide-y">
        {Array.from(groups, ([subject, sources]) => (
          <li key={subject} className="py-1">
            <a
              className="grid min-h-11 content-center gap-1 rounded-md p-2 wrap-anywhere hover:bg-muted"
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
                    choice={choices.get(context)}
                    showLabel={showLabel}
                  />
                ))}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {chooseSource && (
        <ScreenDialog title={t.chooseSource} open onRequestClose={leave}>
          <ReadNotices list={list} choices={choices} />
          {list.complete &&
            !list.data?.skipped &&
            !groups.has(item.subject) && <p>{t.missingNote}</p>}
          {groups.get(item.subject)?.map(({ context, snapshot }) => (
            <ActionButton
              key={context}
              variant="ghost"
              className="h-auto min-h-11 w-full flex-wrap justify-start whitespace-normal wrap-anywhere"
              onPress={() => nav.go({ ...item, context }, { replace: true })}
            >
              {snapshot.data.name}
              <SourceMark choice={choices.get(context)} showLabel />
            </ActionButton>
          ))}
        </ScreenDialog>
      )}
      <NoteDialog
        texts={{ edit: t.note, name: t.title, text: t.noteText }}
        subject={item?.subject ?? null}
        context={item?.context}
        source={<SourceMark choice={itemSource} showLabel={showLabel} />}
        readOnly={!itemSource?.writable}
        leave={leave}
      />
    </section>
  );
}
