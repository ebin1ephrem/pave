import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

/** What a key press inside the confirmation does: Escape is the same as "Not yet". */
export function confirmKeyAction(key: string): "cancel" | null {
  return key === "Escape" ? "cancel" : null;
}

/**
 * "Submit and lock? / Not yet / Yes, submit", shown in place of the Submit button. It is a labelled
 * alert dialog, so the question is read out; focus starts on "Not yet", the safe choice. Escape or
 * "Not yet" calls onCancel (the form then puts focus back on Submit).
 */
export function SubmitConfirm({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);

  return (
    <span
      role="alertdialog"
      aria-labelledby={`${id}-question`}
      className="flex flex-wrap items-center gap-2"
      onKeyDown={(e) => {
        if (confirmKeyAction(e.key) === "cancel") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <span id={`${id}-question`} className="text-[13px] text-muted">Submit and lock?</span>
      <Button ref={cancel} variant="ghost" onClick={onCancel}>Not yet</Button>
      <Button variant="accent" onClick={onConfirm}>Yes, submit</Button>
    </span>
  );
}
