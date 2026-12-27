import { useEffect, type ReactNode } from 'react';
import {
  ResourceEditor,
  useAppState,
  useContextEditor,
  useSdkLocale,
} from '@sempods/app-sdk/react';
import { Dialog } from './Dialog.tsx';
import type { DraftOf } from '@sempods/client-sdk/edit';
import { note } from './note.ts';

/**
 * The dialog opens the SDK editor for the subject and Context in the address.
 * Escape, Close, Back and a press beside it ask before discarding an edit.
 */
export function NoteDialog({
  subject,
  context,
  source,
  texts,
  readOnly = false,
  leave,
}: {
  readonly subject: string | null;
  readonly context?: string;
  readonly source?: ReactNode;
  readonly texts: { edit: string; name: string; text: string };
  readonly readOnly?: boolean;
  readonly leave: () => void;
}) {
  const { messages } = useSdkLocale();
  const edit = useContextEditor(note);
  const { open, close } = edit;
  const { changing } = useAppState();
  useEffect(() => {
    if (changing) return;
    if (subject && context) void open({ subject, context });
    else void close();
  }, [subject, context, changing, open, close]);
  const editor =
    subject &&
    edit.target?.subject === subject &&
    edit.target.context === context
      ? edit.editor
      : null;
  const requestClose = async () => {
    if (await edit.close()) leave();
  };
  return (
    <Dialog
      title={texts.edit}
      open={Boolean(subject && context)}
      onRequestClose={() => void requestClose()}
    >
      {source}
      {edit.phase === 'unavailable' && edit.problem ? (
        <p role="alert">{messages.contextProblems?.[edit.problem]}</p>
      ) : (
        <ResourceEditor
          editor={editor}
          // Unframed: the dialog frames it. A dialog of the design system
          // that marks its content with data-sempods-frame (react-authoring.md)
          // keeps the editor's actions as its footer while the fields scroll.
          presentation="plain"
          quiet
          onClose={() => void requestClose()}
          labels={{ name: texts.name, text: texts.text }}
        >
          {(draft, change) => (
            <NoteFields
              texts={texts}
              draft={draft}
              change={change}
              readOnly={readOnly}
            />
          )}
        </ResourceEditor>
      )}
    </Dialog>
  );
}

type Draft = DraftOf<typeof note>;

export function NoteFields({
  texts,
  draft,
  change,
  readOnly = false,
}: {
  readonly texts: { name: string; text: string };
  readonly draft: Draft;
  readonly change: (draft: Draft) => void;
  readonly readOnly?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {texts.name}
        <input
          className="app-field"
          value={draft.name}
          readOnly={readOnly}
          onChange={(event) =>
            change({ ...draft, name: event.target.value })
          }
          required
        />
      </label>
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {texts.text}
        <textarea
          className="app-field min-h-40"
          value={draft.text ?? ''}
          readOnly={readOnly}
          onChange={(event) =>
            change({ ...draft, text: event.target.value || null })
          }
        />
      </label>
    </div>
  );
}
