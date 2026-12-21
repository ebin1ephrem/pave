import { ListChecks } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { PlanView } from "@/components/collab/plan-editor";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label } from "@/components/ui/input";
import { ACCEPTED_FILE_TYPES, CHECKPOINT_ORDER, type CheckpointType, type Enrollment } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { useLoad } from "@/lib/use-load";
import { completeAction, loadPlans, type PlanAction } from "@/manager/collab";
import { useEnrollment } from "@/founder/use-enrollment";

export default function FounderPlan() {
  const { label: cpLabel } = useCheckpoints();
  const { status, enrollment, reload: reloadEnrollment } = useEnrollment();
  const submitted = (enrollment?.checkpoints ?? []).filter((c) => c.status === "submitted" || c.status === "reviewed");
  const { data, loading, error, reload } = useLoad(enrollment ? `${enrollment.id}:${submitted.length}` : null, () => loadPlans(submitted.map((c) => c.id)));
  // The next switched-on checkpoint, where completed plan actions count as evidence.
  const nextOf = (t: CheckpointType) => {
    const on = enrollment?.checkpoints.map((c) => c.type) ?? [];
    return on[on.indexOf(t) + 1] ?? null;
  };
  const plans = [...CHECKPOINT_ORDER]
    .reverse()
    .map((t) => ({ type: t, checkpoint: submitted.find((c) => c.type === t) }))
    .filter((x) => x.checkpoint && data?.[x.checkpoint.id])
    .map((x) => ({ type: x.type, plan: data![x.checkpoint!.id]! }));

  return (
    <AppShell>
      <PageHeader
        eyebrow={enrollment?.startupName}
        title="90-day plan"
        description="Agreed with your program manager after each checkpoint. Mark an action done by attaching the proof; it then counts as evidence at your next checkpoint."
      />
      <PageBody className="grid gap-10">
        <LoadState loading={status === "loading" || loading} error={status === "error" ? "We could not load your plan." : error} onRetry={status === "error" ? reloadEnrollment : reload}>
          {plans.length === 0 ? (
            <EmptyState icon={ListChecks} title="No plan yet" body="Your program manager drafts a plan after each checkpoint you submit. It will appear here." />
          ) : (
            plans.map(({ type, plan }, i) => (
              <section key={plan.id} className="grid gap-4" aria-label={`Plan after ${cpLabel(type)}`}>
                <div>
                  <p className="eyebrow">{i === 0 ? "Current plan" : "Earlier plan"}</p>
                  <h2 className="display-md mt-2">After {cpLabel(type)}</h2>
                </div>
                <PlanView
                  plan={plan}
                  nextLabel={nextOf(type) ? cpLabel(nextOf(type)!) : null}
                  renderAction={(a) => <ActionControls action={a} enrollment={enrollment!} sourceType={type} onDone={reload} />}
                />
              </section>
            ))
          )}
        </LoadState>
      </PageBody>
    </AppShell>
  );
}

function ActionControls({ action, enrollment, sourceType, onDone }: { action: PlanAction; enrollment: Enrollment; sourceType: CheckpointType; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const id = `done-${action.id}`;

  const run = async (proof: { url: string } | { file: File } | null) => {
    setBusy(true);
    setError(null);
    try {
      await completeAction(action, enrollment, sourceType, proof);
      setOpen(false);
      setUrl("");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not save.");
    } finally {
      setBusy(false);
    }
  };

  const onLink = (e: FormEvent) => {
    e.preventDefault();
    let ok = false;
    try {
      ok = /^https?:$/.test(new URL(url.trim()).protocol);
    } catch {
      ok = false;
    }
    if (!ok) return setError("Enter a full link starting with https://");
    void run({ url: url.trim() });
  };

  if (action.status === "done") {
    return (
      <div>
        <button type="button" disabled={busy} onClick={() => void run(null)} className="cursor-pointer text-[12.5px] text-muted underline-offset-2 hover:text-ink hover:underline">
          {busy ? "Reopening…" : "Not done after all? Reopen"}
        </button>
        {error ? <div className="mt-2"><Notice tone="error">{error}</Notice></div> : null}
      </div>
    );
  }

  return (
    <div>
      {!open ? (
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Mark done</Button>
      ) : (
        <div className="grid gap-3 rounded-[8px] border border-line bg-subtle p-3.5">
          <p className="text-[13px]">Attach the proof: <span className="font-medium">{action.proof}</span></p>
          <form onSubmit={onLink} className="grid gap-1.5">
            <Label htmlFor={`${id}-url`}>Paste a link</Label>
            <div className="flex flex-wrap gap-2">
              <Input id={`${id}-url`} type="url" className="field-sm min-w-0 flex-1 bg-white" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
              <Button size="sm" type="submit" disabled={busy || !url.trim()}>Done with link</Button>
            </div>
          </form>
          <div>
            <Label htmlFor={`${id}-file`}>Or upload a file</Label>
            <input
              id={`${id}-file`}
              ref={file}
              type="file"
              accept={ACCEPTED_FILE_TYPES.join(",")}
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void run({ file: f });
                if (file.current) file.current.value = "";
              }}
              className="block w-full text-[13px] text-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-[6px] file:border file:border-solid file:border-line file:bg-white file:px-3 file:text-[13px] file:font-medium file:text-ink"
            />
            <Hint className="mt-1.5">PDF, image, Word, Excel, PowerPoint, CSV or text. Up to 10 MB.</Hint>
          </div>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="flex items-center justify-between gap-2">
            <span role="status" className="text-[12.5px] text-muted">{busy ? "Saving…" : ""}</span>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setError(null); }}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
