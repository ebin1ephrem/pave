import { useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useModal } from "@/lib/modal";

/**
 * A confirmation in front of the page: role="alertdialog", named by its title and described by its
 * body. Focus starts on Cancel (the safe choice), stays inside, and goes back to the button that
 * opened it; Escape cancels. The server's message, when it refuses, is shown inside as text.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger = false,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (!busy) onCancel();
  };
  useModal(dialog, close, cancel);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-5" onClick={close}>
      <div
        ref={dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className="w-full max-w-[480px] rounded-[12px] bg-canvas p-6 shadow-[var(--shadow-lifted)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={`${id}-title`} className="text-[17px] font-medium tracking-[-0.02em]">{title}</h2>
        <div id={`${id}-body`} className="mt-2 text-[14px] leading-relaxed text-muted">{body}</div>
        {error ? <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button ref={cancel} type="button" variant="ghost" disabled={busy} onClick={close}>Cancel</Button>
          <Button type="button" variant={danger ? "danger" : "primary"} disabled={busy} onClick={onConfirm}>
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
