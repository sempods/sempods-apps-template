import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useSdkLocale } from '@sempods/app-sdk/react';

/**
 * A modal screen for an item or an action, on the browser's own <dialog>:
 * it keeps the focus inside, makes the page behind it inert and closes on
 * Escape. Every way to close it goes through `onRequestClose`, so the caller
 * decides, for example after the SDK asked about unsaved changes. Replace it
 * with the design system's dialog; keep that contract.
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
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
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
      className="m-auto w-[min(40rem,100%)] max-h-full overflow-auto rounded-(--sempods-radius) border border-(--sempods-line) bg-(--sempods-bg) p-6 text-(--sempods-text) backdrop:bg-black/40"
    >
      {open && (
        <div className="grid gap-4">
          <div className="flex items-start justify-between gap-2">
            <h2 id={heading} className="text-xl font-semibold wrap-anywhere">
              {title}
            </h2>
            <button
              type="button"
              className="min-h-11 min-w-11 rounded-(--sempods-radius) text-xl"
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
