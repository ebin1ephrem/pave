import { useState, type FormEvent } from "react";
import { Notice } from "@/components/patterns/notice";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";
import type { EvidenceRow, ReviewStatusValue } from "@/founder/api";
import { cn } from "@/lib/utils";
import { reviewEvidence } from "@/manager/collab";

const CHOICES: { value: ReviewStatusValue; label: string; on: string }[] = [
  { value: "accepted", label: "Accepted", on: "border-ok bg-ok text-white" },
  { value: "weak", label: "Weak", on: "border-warn bg-warn text-white" },
  { value: "rejected", label: "Rejected", on: "border-danger bg-danger text-white" },
];

/** Accepted, weak or rejected, with a short note. The verdict feeds scoring and the gap list. */
export function ReviewControls({ item, onSaved }: { item: EvidenceRow; onSaved: (status: ReviewStatusValue, note: string) => void }) {
  const [status, setStatus] = useState<ReviewStatusValue>(item.review_status);
  const [note, setNote] = useState(item.review_note ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const needsNote = status === "weak" || status === "rejected";
  const unchanged = status === item.review_status && note.trim() === (item.review_note ?? "");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      await reviewEvidence(item.id, status, note);
      setResult({ tone: "ok", text: "Review saved. The founder sees it, and scores update the next time results are opened." });
      onSaved(status, note.trim());
    } catch (err) {
      setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not save." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <fieldset>
        <legend className="label">Your review</legend>
        <div className="flex flex-wrap gap-1.5">
          {CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={status === c.value}
              onClick={() => setStatus(c.value)}
              className={cn("pill h-8 cursor-pointer px-3 text-[12.5px] transition-colors duration-[180ms]", status === c.value ? c.on : "hover:border-ink hover:text-ink")}
            >
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <Label htmlFor={`review-note-${item.id}`}>Note to the founder {needsNote ? "" : <span className="font-normal text-muted">(optional)</span>}</Label>
        <Textarea
          id={`review-note-${item.id}`}
          className="min-h-[64px] bg-white"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={needsNote ? "What is missing or wrong, and what would be accepted?" : ""}
          maxLength={1000}
        />
      </div>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      <div>
        <Button size="sm" type="submit" disabled={busy || unchanged || status === "pending" || (needsNote && note.trim().length < 5)}>
          {busy ? "Saving…" : "Save review"}
        </Button>
      </div>
    </form>
  );
}
