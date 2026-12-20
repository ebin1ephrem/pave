import { CalendarClock } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint, Input, Label } from "@/components/ui/input";
import { CHECKPOINT_SETUPS, type CheckpointSetup, type CheckpointType, type Window } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { useLoad } from "@/lib/use-load";
import { describeEmails, EmailsNotSent, listWindows, saveWindow, setCheckpointSetup } from "@/ops/api";

export default function ManagerCheckpoints() {
  const { user, programId } = useSession();
  const key = user?.preview ? null : programId;
  const { data, loading, error, reload } = useLoad(key, () => listWindows(programId!));
  const { types } = useCheckpoints();

  return (
    <AppShell>
      <PageHeader
        eyebrow={user?.programs.find((p) => p.id === programId)?.name}
        title="Checkpoints"
        description="Choose which checkpoints this program runs, then open each one to let founders fill it in and submit. Close it to stop new submissions. Opening emails every founder in the program."
      />
      <PageBody>
        {!key ? (
          <EmptyState icon={CalendarClock} title="No program selected" body="You are not assigned to a program yet." />
        ) : (
          <LoadState loading={loading} error={error} onRetry={reload}>
            <SetupCard programId={key} onSaved={reload} />
            <div className={`mt-6 grid gap-4 ${types.length === 3 ? "lg:grid-cols-3" : types.length === 2 ? "lg:grid-cols-2" : "lg:max-w-[440px]"}`}>
              {types.map((type) => (
                <WindowCard key={type} programId={key} type={type} current={data?.[type] ?? { is_open: false, due_date: null }} onSaved={reload} />
              ))}
            </div>
          </LoadState>
        )}
      </PageBody>
    </AppShell>
  );
}

function SetupCard({ programId, onSaved }: { programId: string; onSaved: () => void }) {
  const { setProgramSetup } = useSession();
  const { setup } = useCheckpoints();
  const [busy, setBusy] = useState<CheckpointSetup | null>(null);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const choose = async (next: CheckpointSetup) => {
    if (next === setup) return;
    const off = { evaluation: "Midline and Endline", benchmark_endline: "Midline", full: null }[next];
    if (off && !window.confirm(`Switch off ${off}? Any answers and evidence already entered are kept but hidden, and its window is closed. Switching it back on shows them again.`)) return;
    setBusy(next);
    setResult(null);
    try {
      await setCheckpointSetup(programId, next);
      setProgramSetup(programId, next);
      setResult({
        tone: "ok",
        text:
          next === "evaluation"
            ? "Saved. This program now runs a single Evaluation."
            : setup === "evaluation"
              ? "Saved. The Evaluation is now the Benchmark; answers already given are kept."
              : "Saved.",
      });
      onSaved();
    } catch (err) {
      setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not work." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-medium tracking-[-0.02em]">Checkpoints in this program</h2>
      <p className="mt-1 max-w-[70ch] text-[13.5px] text-muted">
        Benchmark is always on. Switching a checkpoint off hides it everywhere; nothing already entered is deleted.
      </p>
      <div role="radiogroup" aria-label="Checkpoints in this program" className="mt-4 grid gap-3 md:grid-cols-3">
        {CHECKPOINT_SETUPS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={setup === o.value}
            disabled={busy !== null}
            onClick={() => void choose(o.value)}
            className={`rounded-[10px] border p-4 text-left transition-colors ${setup === o.value ? "border-ink bg-subtle" : "border-line hover:border-[#b9b9b9]"}`}
          >
            <span className="flex items-center gap-2 text-[14px] font-medium">
              <span className={`size-3 rounded-full border ${setup === o.value ? "border-ink bg-ink" : "border-[#b9b9b9]"}`} aria-hidden="true" />
              {o.label}
              {busy === o.value ? <span className="text-[12px] font-normal text-muted">Saving…</span> : null}
            </span>
            <span className="mt-1.5 block text-[12.5px] leading-relaxed text-muted">{o.description}</span>
          </button>
        ))}
      </div>
      {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </Card>
  );
}

function WindowCard({ programId, type, current, onSaved }: { programId: string; type: CheckpointType; current: Window; onSaved: () => void }) {
  const { label: cpLabel } = useCheckpoints();
  const [due, setDue] = useState(current.due_date ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  useEffect(() => setDue(current.due_date ?? ""), [current.due_date]);

  const save = async (isOpen: boolean) => {
    setBusy(true);
    setResult(null);
    try {
      const emails = await saveWindow(programId, type, { is_open: isOpen, due_date: due || null }, current.is_open);
      setResult({
        tone: "ok",
        text: emails ? `Opened. ${describeEmails(emails)}` : isOpen ? "Saved." : current.is_open ? "Closed. Founders can no longer submit." : "Saved.",
      });
      onSaved();
    } catch (err) {
      if (err instanceof EmailsNotSent) {
        // The window is open; only the emails failed. Show it as open so it is not opened twice.
        // There is no deduplicated resend for this email, so the message is all we offer.
        setResult({ tone: "error", text: err.message });
        onSaved();
      } else {
        setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not work." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-medium tracking-[-0.02em]">{cpLabel(type)}</h2>
        <Badge tone={current.is_open ? "ok" : "faint"}>{current.is_open ? "Open" : "Closed"}</Badge>
      </div>
      <div className="mt-4">
        <Label htmlFor={`due-${type}`}>Due date</Label>
        <Input id={`due-${type}`} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <Hint className="mt-1.5">Founders who have not submitted get one reminder in the three days before this date.</Hint>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {current.is_open ? (
          <>
            <Button size="sm" disabled={busy || due === (current.due_date ?? "")} onClick={() => void save(true)}>Save date</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void save(false)}>Close</Button>
          </>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => void save(true)}>{busy ? "Opening…" : "Open and email founders"}</Button>
        )}
      </div>
      {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </Card>
  );
}
