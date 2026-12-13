import {
  useId,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useSdkLocale } from '@sempods/app-sdk/react';

/** Whether a pointer event lies outside the dialog's box, on its backdrop. */
function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}

/**
 * A modal screen for an item or an action, on the browser's own <dialog>:
 * it keeps the focus inside, makes the page behind it inert, and returns the
 * focus to where it was when it closes, also when it unmounts. Escape, its
 * close button and a press on the backdrop go through `onRequestClose`, so
 * the caller decides, for example after the SDK asked about unsaved changes.
 * Replace it with the design system's dialog; keep that contract.
 */
export function Dialog({
  title,
  open,
  onRequestClose,
  children,
}: {
  readonly title: string;
  readonly open: boolean;
  readonly onRequestClose: () => void;
  readonly children: ReactNode;
}) {
  const { messages } = useSdkLocale();
  const ref = useRef<HTMLDialogElement>(null);
  // A press counts only when it starts and ends on the backdrop, so a text
  // selection dragged out of the dialog does not close it.
  const pressed = useRef(false);
  const heading = useId();
  // Before paint, and closed again before the element leaves the page:
  // closing a modal dialog returns the focus to the element it came from.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onCancel={(event) => {
        // Escape asks; the dialog stays until the caller closes it.
        event.preventDefault();
        onRequestClose();
      }}
      onPointerDown={(event: PointerEvent<HTMLDialogElement>) => {
        pressed.current = onBackdrop(event);
      }}
      onClick={(event) => {
        if (pressed.current && onBackdrop(event)) onRequestClose();
        pressed.current = false;
      }}
      className="m-auto w-[min(40rem,100%)] max-h-full overflow-auto rounded-(--sempods-radius) border border-(--sempods-line) bg-(--sempods-bg) p-6 text-(--sempods-text) backdrop:bg-black/40"
    >
      {open && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="flex items-start justify-between gap-2">
            <h2 id={heading} className="min-w-0 text-xl font-semibold wrap-anywhere">
              {title}
            </h2>
            <button
              type="button"
              className="min-h-11 min-w-11 shrink-0 rounded-(--sempods-radius) text-xl"
              aria-label={messages.controls.close}
              onClick={onRequestClose}
            >
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
