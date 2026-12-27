import { useEffect, type ReactNode } from 'react';
import {
  ResourceEditor,
  useAppState,
  useContextEditor,
  useSdkLocale,
} from '@sempods/app-sdk/react';
import { Input, ScreenDialog, Textarea } from '@sempods/app-ui';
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
    <ScreenDialog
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
          // Unframed: the dialog frames it, and its actions become the
          // dialog's footer, which stays while the fields scroll.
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
    </ScreenDialog>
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
    <div className="grid gap-4">
      <label className="grid gap-1.5">
        {texts.name}
        <Input
          value={draft.name}
          readOnly={readOnly}
          onChange={(event) =>
            change({ ...draft, name: event.target.value })
          }
          required
        />
      </label>
      <label className="grid gap-1.5">
        {texts.text}
        <Textarea
          className="min-h-40"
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
