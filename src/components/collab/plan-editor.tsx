import { Check, ExternalLink, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { DIMENSIONS, type DimensionCode } from "../../../framework/schema";
import { Notice } from "@/components/patterns/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint, Input, Label, Select, Textarea } from "@/components/ui/input";
import { checkpointLabel, nextCheckpoint, type Checkpoint } from "@/founder/api";
import { actionProofHref, createPlan, deletePlan, savePlan, type ActionEdit, type Plan, type PlanAction } from "@/manager/collab";
import type { DimensionResult } from "@/manager/compute";
import { byNeed, DEFAULT_OWNER, draftPlan, targetDate } from "@/manager/plan";
import { DIMENSION_NAME } from "@/manager/shared";
import { useCheckpoints } from "@/lib/checkpoints";

const fmt = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

/** The manager's view of a checkpoint's 90-day plan: draft it, edit it, see what founders completed. */
export function PlanEditor({
  plan,
  checkpoint,
  dims,
  canManage,
  onChanged,
}: {
  plan: Plan | null;
  checkpoint: Checkpoint;
  dims: Record<DimensionCode, DimensionResult>;
  canManage: boolean;
  onChanged: () => void;
}) {
  const { label: cpLabel, setup } = useCheckpoints();
  // Done actions count as evidence at the program's next switched-on checkpoint; none after the last.
  const next = nextCheckpoint(checkpoint.type, setup);
  const nextName = next ? checkpointLabel(next, setup) : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const order = byNeed(dims);

  const onDraft = async () => {
    setBusy(true);
    setError(null);
    try {
      await createPlan(checkpoint.id, targetDate(checkpoint.submitted_at), draftPlan(dims));
      setEditing(true);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="plan-heading" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">After {cpLabel(checkpoint.type)}</p>
          <h2 id="plan-heading" className="display-md mt-2">90-day plan</h2>
        </div>
        {plan && canManage && !editing ? <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Edit plan</Button> : null}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}

      {!plan ? (
        <Card className="p-5">
          <p className="text-[14px]">No plan yet for this checkpoint.</p>
          <Hint className="mt-1.5">
            The draft is weighted to the bottleneck ({DIMENSION_NAME[order[0]!]}): four actions for it and three each for the next two lowest
            dimensions ({DIMENSION_NAME[order[1]!]}, {DIMENSION_NAME[order[2]!]}). Each action is a piece of proof their next stages need. The
            wording comes from the framework; edit it before founders rely on it.
          </Hint>
          {canManage ? <Button className="mt-4" size="sm" disabled={busy} onClick={() => void onDraft()}>{busy ? "Drafting…" : "Draft plan"}</Button> : null}
        </Card>
      ) : editing ? (
        <Editor plan={plan} onDone={() => { setEditing(false); onChanged(); }} onCancel={() => setEditing(false)} />
      ) : (
        <PlanView plan={plan} nextLabel={nextName} />
      )}
    </section>
  );
}

export function PlanView({ plan, nextLabel, renderAction }: { plan: Plan; nextLabel: string | null; renderAction?: (a: PlanAction) => React.ReactNode }) {
  const done = plan.actions.filter((a) => a.status === "done").length;
  const dims = DIMENSIONS.filter((d) => plan.actions.some((a) => a.dimension === d.code));
  return (
    <div className="grid gap-4">
      <Card className="grid gap-1.5 p-5">
        <p className="eyebrow">In 90 days we will have</p>
        <p className="text-[15px]">{plan.success_statement || <span className="text-muted">No success statement yet.</span>}</p>
        <p className="text-[13px] text-muted">
          Target {fmt(plan.target_date)} · {done} of {plan.actions.length} actions done
          {nextLabel ? ` · proof attached to a done action counts as evidence at ${nextLabel}` : ""}
        </p>
      </Card>
      {dims.map((d) => (
        <Card key={d.code} className="p-5">
          <h3 className="text-[17px] font-medium tracking-[-0.02em]">{d.name}</h3>
          <ol className="mt-3 grid gap-3">
            {plan.actions.filter((a) => a.dimension === d.code).map((a) => (
              <li key={a.id} className="grid gap-1.5 border-b border-line pb-3 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-[14px] font-medium">{a.action}</p>
                  {a.status === "done" ? <Badge tone="ok"><Check className="size-3" aria-hidden="true" /> Done</Badge> : <Badge>Open</Badge>}
                </div>
                <p className="text-[13px] text-muted">
                  Owner: {a.owner} · Done when: {a.proof}
                  {a.due_date ? ` · Due ${fmt(a.due_date)}` : ""}
                </p>
                {a.status === "done" ? <DoneProof action={a} nextLabel={nextLabel} /> : null}
                {renderAction ? renderAction(a) : null}
              </li>
            ))}
          </ol>
        </Card>
      ))}
    </div>
  );
}

function DoneProof({ action, nextLabel }: { action: PlanAction; nextLabel: string | null }) {
  const open = async () => {
    const href = await actionProofHref(action);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  };
  return (
    <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
      <button type="button" onClick={() => void open()} className="inline-flex cursor-pointer items-center gap-1 font-medium text-ink underline-offset-2 hover:underline">
        Proof: {action.proof_file_name ?? action.proof_url} <ExternalLink className="size-3" aria-hidden="true" />
      </button>
      {action.evidence_id && nextLabel ? <span>· filed as evidence for {nextLabel}</span> : null}
      {action.done_at ? <span>· {fmt(action.done_at)}</span> : null}
    </p>
  );
}

function Editor({ plan, onDone, onCancel }: { plan: Plan; onDone: () => void; onCancel: () => void }) {
  const [statement, setStatement] = useState(plan.success_statement);
  const [target, setTarget] = useState(plan.target_date ?? "");
  const [rows, setRows] = useState<(ActionEdit & { key: string; status?: string })[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setRows(plan.actions.map((a) => ({ ...a, key: a.id })));
  }, [plan]);

  const set = (key: string, patch: Partial<ActionEdit>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const onSave = async () => {
    setBusy(true);
    setError(null);
    try {
      await savePlan(plan, { success_statement: statement.trim(), target_date: target || null }, rows.map(({ key: _k, status: _s, ...r }) => r));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not save.");
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async () => {
    setBusy(true);
    try {
      await deletePlan(plan.id);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Card className="grid gap-4 p-5 sm:grid-cols-[1fr_200px]">
        <div>
          <Label htmlFor="plan-statement">In 90 days we will have…</Label>
          <Textarea id="plan-statement" className="min-h-[70px]" value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="One measurable sentence agreed with the founders." />
        </div>
        <div>
          <Label htmlFor="plan-target">Target date</Label>
          <Input id="plan-target" type="date" value={target} onChange={(e) => setTarget(e.target.value)} />
        </div>
      </Card>

      {rows.map((r, i) => (
        <Card key={r.key} className="grid gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display text-[12px] font-medium text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</p>
            <span className="flex items-center gap-2">
              {r.status === "done" ? <Badge tone="ok">Done</Badge> : null}
              <button type="button" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} aria-label={`Remove action ${i + 1}`} className="grid size-8 cursor-pointer place-items-center rounded-[6px] text-muted hover:bg-subtle hover:text-danger">
                <X className="size-4" aria-hidden="true" />
              </button>
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <div>
              <Label htmlFor={`a-dim-${r.key}`}>Dimension</Label>
              <Select id={`a-dim-${r.key}`} className="field-sm" value={r.dimension} onChange={(e) => set(r.key, { dimension: e.target.value as DimensionCode, evidence_type: null, question_id: null })}>
                {DIMENSIONS.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor={`a-action-${r.key}`}>Action</Label>
              <Textarea id={`a-action-${r.key}`} className="min-h-[56px]" value={r.action} onChange={(e) => set(r.key, { action: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_160px]">
            <div>
              <Label htmlFor={`a-proof-${r.key}`}>Proof that shows it is done</Label>
              <Input id={`a-proof-${r.key}`} className="field-sm" value={r.proof} onChange={(e) => set(r.key, { proof: e.target.value })} />
            </div>
            <div>
              <Label htmlFor={`a-owner-${r.key}`}>Owner</Label>
              <Input id={`a-owner-${r.key}`} className="field-sm" value={r.owner} onChange={(e) => set(r.key, { owner: e.target.value })} />
            </div>
            <div>
              <Label htmlFor={`a-due-${r.key}`}>Due (optional)</Label>
              <Input id={`a-due-${r.key}`} type="date" className="field-sm" value={r.due_date ?? ""} onChange={(e) => set(r.key, { due_date: e.target.value || null })} />
            </div>
          </div>
          {!r.evidence_type ? <Hint>Proof for this action is kept on the plan but not filed as evidence, because it is not tied to a proof type.</Hint> : null}
        </Card>
      ))}

      <div>
        <Button size="sm" variant="secondary" onClick={() => setRows((x) => [...x, { key: crypto.randomUUID(), dimension: "CUS", action: "", proof: "", owner: DEFAULT_OWNER, due_date: null, evidence_type: null, question_id: null }])}>
          <Plus className="size-3.5" aria-hidden="true" /> Add action
        </Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <span className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => void onSave()}>{busy ? "Saving…" : "Save plan"}</Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        </span>
        {confirmDelete ? (
          <span className="flex items-center gap-2 text-[13px]">
            Delete the whole plan?
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void onDelete()}>Delete</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Keep</Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete plan</Button>
        )}
      </div>
    </div>
  );
}
