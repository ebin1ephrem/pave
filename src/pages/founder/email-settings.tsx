import { useEffect, useId, useState } from "react";
import { LoadState, Notice } from "@/components/patterns/notice";
import { cn } from "@/lib/utils";
import { loadReminderPreference, REMINDERS_HINT, REMINDERS_LABEL, saveReminderPreference, savedText } from "@/founder/email-settings";

/**
 * "Email settings" in the founder area: one labelled switch for reminder emails. A real button with
 * role="switch", so Space and Enter work; a 44px tap area; no animation.
 * `initial` lets tests and previews render a known state without loading; `initialLoadError` lets
 * tests render a failed load.
 */
export function EmailSettings({ initial, preview = false, initialLoadError = null }: { initial?: boolean; preview?: boolean; initialLoadError?: string | null }) {
  const [on, setOn] = useState<boolean | null>(initial ?? (preview ? true : null));
  const [loadError, setLoadError] = useState<string | null>(initialLoadError);
  /** Bumped by "Try again" after a failed load, to load again. */
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const id = useId();

  useEffect(() => {
    if (initial !== undefined || preview) return;
    let cancelled = false;
    setLoadError(null);
    loadReminderPreference()
      .then((v) => !cancelled && setOn(v))
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [initial, preview, attempt]);

  const onToggle = async () => {
    if (on === null || busy || preview) return;
    setBusy(true);
    setResult(null);
    try {
      const saved = await saveReminderPreference(!on);
      setOn(saved);
      setResult({ tone: "ok", text: savedText(saved) });
    } catch (e) {
      setResult({ tone: "error", text: e instanceof Error ? e.message : "That change was not saved. Try again." });
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <LoadState loading={false} error={loadError} onRetry={() => setAttempt((n) => n + 1)}>
        {null}
      </LoadState>
    );
  }
  if (on === null) return <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>;

  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-4 rounded-[12px] border border-line p-4">
        <div className="min-w-0">
          <p id={`${id}-label`} className="text-[14px] font-medium">{REMINDERS_LABEL}</p>
          <p id={`${id}-hint`} className="mt-1 text-[13px] leading-relaxed text-muted">{REMINDERS_HINT}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          aria-disabled={busy || preview || undefined}
          onClick={() => void onToggle()}
          className="-my-1.5 -mr-1.5 grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-full"
        >
          <span aria-hidden="true" className={cn("inline-flex h-6 w-10 items-center rounded-full border p-0.5", on ? "justify-end border-ink bg-ink" : "justify-start border-line-control bg-subtle")}>
            <span className={cn("block size-[18px] rounded-full bg-canvas", !on && "border border-line-control")} />
          </span>
          <span className="sr-only">{on ? "On" : "Off"}</span>
        </button>
      </div>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
    </div>
  );
}
