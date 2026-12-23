import { useId, useState } from "react";
import { ConfirmDialog } from "@/components/patterns/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Hint, Label, Select } from "@/components/ui/input";
import { PROGRAM_STATUSES, statusLabel, type ProgramRow, type ProgramStatus } from "@/ops/api";
import { confirmCopy, sendProgramAction, type ProgramAction, type ProgramActionApi } from "@/ops/program-actions";

/**
 * Merstra admin only, on a program card: change its status, move it to another organisation, or
 * delete it. Every button only asks; nothing is sent until the confirmation is accepted.
 */
export function AdminProgramControls({
  program,
  tenantId,
  tenants,
  onDone,
  api,
  initialPending = null,
}: {
  program: ProgramRow;
  tenantId: string;
  tenants: { id: string; name: string }[];
  /** After a change: the message to show and a reload of the list. */
  onDone: (message: string) => void;
  /** For tests: the calls made once a confirmation is accepted. */
  api?: ProgramActionApi;
  /** For tests: a confirmation already open. */
  initialPending?: ProgramAction | null;
}) {
  const id = useId();
  const [status, setStatus] = useState(program.status as ProgramStatus);
  const [target, setTarget] = useState(tenantId);
  const [pending, setPending] = useState<ProgramAction | null>(initialPending);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fromTenant = tenants.find((t) => t.id === tenantId)?.name ?? "its organisation";
  const others = tenants.filter((t) => t.id !== tenantId);

  const ask = (action: ProgramAction) => {
    setError(null);
    setPending(action);
  };
  const cancel = () => {
    setPending(null);
    setError(null);
  };
  // The only place a change is sent: the confirmation's own button.
  const onConfirm = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const message = await sendProgramAction(program.id, program.name, pending, api);
      setPending(null);
      onDone(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };
  const copy = pending ? confirmCopy(pending, program, fromTenant) : null;

  return (
    <div className="mt-4 grid gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[160px] flex-1">
          <Label htmlFor={`${id}-status`}>Status</Label>
          <Select id={`${id}-status`} className="field-sm" value={status} onChange={(e) => setStatus(e.target.value as ProgramStatus)}>
            {PROGRAM_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </Select>
        </div>
        <Button type="button" size="sm" variant="secondary" disabled={status === program.status} onClick={() => ask({ kind: "status", status })}>
          Change status
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[160px] flex-1">
          <Label htmlFor={`${id}-tenant`}>Organisation</Label>
          <Select id={`${id}-tenant`} className="field-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value={tenantId}>{fromTenant} (current)</option>
            {others.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={target === tenantId}
          onClick={() => ask({ kind: "tenant", tenantId: target, tenantName: others.find((t) => t.id === target)?.name ?? "" })}
        >
          Move program
        </Button>
      </div>
      <Hint>A program with startups enrolled cannot move to another organisation.</Hint>

      <div>
        <Button type="button" size="sm" variant="danger" onClick={() => ask({ kind: "delete" })}>Delete program</Button>
      </div>

      {copy ? (
        <ConfirmDialog
          title={copy.title}
          body={copy.body}
          confirmLabel={copy.confirm}
          danger={copy.danger}
          busy={busy}
          error={error}
          onConfirm={() => void onConfirm()}
          onCancel={cancel}
        />
      ) : null}
    </div>
  );
}
