import { Download, Send, Upload, Users } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { CHECKPOINT_ORDER, type CheckpointStatus } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { downloadCsv } from "@/lib/csv";
import { useLoad } from "@/lib/use-load";
import { addStartupAndInvite } from "@/ops/add-startup";
import {
  addStartup,
  deleteStartup,
  describeEmails,
  EmailsNotSent,
  exportStartup,
  importStartups,
  inviteFounder,
  linkFounders,
  listProgramInvites,
  listStartups,
  releaseInvites,
  removeFounder,
  reopenCheckpoint,
  type FounderInvite,
  type Person,
  type StartupRow,
} from "@/ops/api";
import {
  heldCount,
  INVITE_LABEL,
  inviteBadgeStatus,
  INVITES_FAILED,
  invitesByFounder,
  releaseAll,
  runImport,
  summariseOutcomes,
  type ImportOutcome,
  type OutcomeStatus,
} from "@/ops/founder-invites";
import { afterInvite } from "@/ops/invite-form";
import { canRemoveFounders, founderLabel, founderPlaces, removeBlockedReason, removeConfirmText, removeResultText } from "@/ops/remove-founder";
import {
  checkRows,
  countStatuses,
  IMPORT_COLUMNS,
  IMPORT_TEMPLATE_ROWS,
  importPayload,
  MAX_IMPORT_BYTES,
  notCsvReason,
  readImportCsv,
  STATUS_LABEL,
  type ImportColumn,
  type ImportRow,
  type RowStatus,
} from "@/ops/startup-import";

const STATUS: Record<CheckpointStatus, { label: string; tone: BadgeTone }> = {
  not_started: { label: "Not started", tone: "faint" },
  in_progress: { label: "In progress", tone: "accent" },
  submitted: { label: "Submitted", tone: "dark" },
  reviewed: { label: "Reviewed", tone: "ok" },
};
const ROW_TONE: Record<RowStatus, BadgeTone> = {
  ok: "ok",
  duplicate: "warn",
  invalid_email: "danger",
  missing_field: "danger",
  invalid_value: "danger",
  skipped: "faint",
};
const OUTCOME_TONE: Record<OutcomeStatus, BadgeTone> = { sent: "ok", held: "accent", skipped: "warn", failed: "danger" };
const INVITE_TONE: Record<NonNullable<FounderInvite["status"]> | "none", BadgeTone> = {
  none: "faint",
  held: "accent",
  queued: "neutral",
  sent: "ok",
  skipped: "warn",
  failed: "danger",
};
type Result = { tone: "ok" | "error" | "info"; text: string } | null;
const message = (e: unknown) => (e instanceof Error ? e.message : "That did not work.");
const thisYear = () => new Date().getFullYear();

export default function ManagerStartups() {
  const { user, programId } = useSession();
  const key = user?.preview ? null : programId;
  const { data, loading, error, reload } = useLoad(key, () => listStartups(programId!));
  const invites = useLoad(key ? `invites:${key}` : null, () => listProgramInvites(programId!));
  const programName = user?.programs.find((p) => p.id === programId)?.name;
  const byFounder = useMemo(() => invitesByFounder(invites.data ?? []), [invites.data]);
  const existing = useMemo(
    () => ({
      startupNames: (data ?? []).map((s) => s.name),
      founderEmails: (data ?? []).flatMap((s) => s.founders.map((f) => f.email ?? "")).filter(Boolean),
    }),
    [data],
  );
  const reloadAll = () => {
    reload();
    invites.reload();
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow={programName}
        title="Startups"
        description="Add startups one at a time or by CSV, then invite their founders. A startup can have several founders; they share one submission per checkpoint."
      />
      <PageBody className="grid gap-6">
        {!key ? (
          <EmptyState icon={Users} title="No program selected" body="You are not assigned to a program yet. Ask your administrator to assign you." />
        ) : (
          <>
            <AddOne programId={key} onAdded={reloadAll} />
            <ImportStartups programId={key} existing={existing} onImported={reloadAll} />
            <SendInvites programId={key} held={heldCount(invites.data ?? [])} onSent={reloadAll} />
            {invites.error ? (
              <div className="flex flex-wrap items-center gap-3">
                <Notice tone="error">{INVITES_FAILED}</Notice>
                <Button size="sm" variant="secondary" onClick={invites.reload}>Try again</Button>
              </div>
            ) : null}
            <LoadState loading={loading} error={error} onRetry={reload}>
              {data && data.length === 0 ? (
                <EmptyState icon={Users} title="No startups in this program" body="Add the first one above." />
              ) : (
                <div className="grid gap-4">
                  {(data ?? []).map((s) => (
                    <StartupCard
                      key={s.enrollmentId}
                      startup={s}
                      invites={byFounder}
                      invitesFailed={!!invites.error}
                      canDelete={user?.role === "customer_admin"}
                      canRemove={canRemoveFounders(user)}
                      onChanged={reloadAll}
                    />
                  ))}
                </div>
              )}
            </LoadState>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}

function AddOne({ programId, onAdded }: { programId: string; onAdded: () => void }) {
  const [form, setForm] = useState({ name: "", sector: "", email: "", founder: "" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const outcome = await addStartupAndInvite(form, {
      addStartup: (name, sector) => addStartup(programId, name, sector),
      inviteFounder,
    });
    setResult({ tone: outcome.tone, text: outcome.text });
    // Once the startup exists the form is cleared, so pressing Add again cannot create it twice.
    if (outcome.added) setForm({ name: "", sector: "", email: "", founder: "" });
    onAdded();
    setBusy(false);
  };

  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-medium tracking-[-0.02em]">Add a startup</h2>
      <form onSubmit={onSubmit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label htmlFor="s-name">Startup name</Label>
          <Input id="s-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="s-sector">Sector</Label>
          <Input id="s-sector" value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="s-email">Founder email</Label>
          <Input id="s-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="s-founder">Founder name</Label>
          <Input id="s-founder" value={form.founder} onChange={(e) => setForm({ ...form, founder: e.target.value })} />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={busy || !form.name.trim()}>{busy ? "Adding…" : "Add startup"}</Button>
        </div>
      </form>
      {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </Card>
  );
}

const COLUMN_HEAD: Record<ImportColumn, string> = {
  startup_name: "Startup",
  founder_name: "Founder",
  founder_email: "Founder email",
  sector: "Sector",
  website: "Website",
  founded_year: "Founded",
};

/**
 * Upload by CSV: read and check in the browser, let the manager fix or skip rows, and create
 * nothing until "Import" is pressed. Then the startups are created in one step and founders are
 * linked, with their invitations held unless "Hold invites" is turned off.
 */
function ImportStartups({
  programId,
  existing,
  onImported,
}: {
  programId: string;
  existing: { startupNames: string[]; founderEmails: string[] };
  onImported: () => void;
}) {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [hold, setHold] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<ImportOutcome[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const checked = useMemo(() => (rows ? checkRows(rows, existing, thisYear()) : []), [rows, existing]);
  const counts = countStatuses(checked);
  const problems = checked.length - counts.ok - counts.skipped;

  const reset = () => {
    setRows(null);
    setEditing(null);
    if (input.current) input.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    reset();
    setFileError(null);
    setError(null);
    setOutcomes(null);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return setFileError("That file is over 1 MB. Split it into smaller files.");
    const text = await file.text();
    const notCsv = notCsvReason(file.name, text.slice(0, 4));
    if (notCsv) return setFileError(notCsv);
    const parsed = readImportCsv(text);
    if (parsed.error) return setFileError(parsed.error);
    setRows(parsed.rows);
  };

  const update = (line: number, change: Partial<ImportRow>) => setRows((rs) => rs?.map((r) => (r.line === line ? { ...r, ...change } : r)) ?? null);

  const onConfirm = async () => {
    const payload = importPayload(checked, thisYear());
    if (!payload.length) return;
    setBusy(true);
    setError(null);
    try {
      const out = await runImport(payload, hold, {
        importStartups: (r) => importStartups(programId, r),
        linkFounders: (h, founders) => linkFounders(programId, h, founders),
      });
      setOutcomes(out);
      reset();
      onImported();
    } catch (e) {
      setError(`Nothing was imported. ${message(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-medium tracking-[-0.02em]">Add many by CSV</h2>
        <Button size="sm" variant="ghost" onClick={() => downloadCsv("pave-startups-template.csv", IMPORT_TEMPLATE_ROWS)}>
          <Download className="size-3.5" aria-hidden="true" /> Download template
        </Button>
      </div>
      <p className="mt-1.5 text-[13.5px] font-medium">Save your spreadsheet as CSV first.</p>
      <p className="hint mt-1">
        Columns: {IMPORT_COLUMNS.join(", ")}. One startup and one founder per row; startup name and founder email are required. You can check, fix or skip rows before anything is created.
      </p>
      <div className="mt-4">
        <Label htmlFor="csv-file">CSV file</Label>
        <input
          id="csv-file"
          ref={input}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void onFile(e.target.files?.[0])}
          className="block w-full text-[13px] text-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-[6px] file:border file:border-solid file:border-line file:bg-white file:px-3 file:text-[13px] file:font-medium file:text-ink"
        />
      </div>
      {fileError ? <div className="mt-3"><Notice tone="error">{fileError}</Notice></div> : null}

      {rows ? (
        <div className="mt-4 grid gap-3">
          <p className="text-[13px]" aria-live="polite">
            <span className="font-medium">{counts.ok}</span> ready
            {problems ? <>, <span className="font-medium text-danger">{problems}</span> to fix or skip</> : null}
            {counts.skipped ? <>, {counts.skipped} skipped</> : null}. Only rows marked OK are imported.
          </p>
          <div className="max-h-[420px] overflow-auto rounded-[8px] border border-line">
            <table className="w-full min-w-[900px] text-left text-[12.5px]">
              <thead className="sticky top-0 bg-subtle">
                <tr>
                  <th className="px-2.5 py-2 font-medium">Line</th>
                  {IMPORT_COLUMNS.map((c) => <th key={c} className="px-2.5 py-2 font-medium">{COLUMN_HEAD[c]}</th>)}
                  <th className="px-2.5 py-2 font-medium">Status</th>
                  <th className="px-2.5 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {checked.map((r) => (
                  <tr key={r.line} className={`border-t border-line align-top ${r.status === "skipped" ? "text-faint" : ""}`}>
                    <td className="px-2.5 py-1.5 tabular-nums">{r.line}</td>
                    {IMPORT_COLUMNS.map((c) => (
                      <td key={c} className="px-2.5 py-1.5">
                        {editing === r.line ? (
                          <Input
                            className="field-sm min-w-[110px]"
                            aria-label={`${COLUMN_HEAD[c]}, line ${r.line}`}
                            value={r[c]}
                            onChange={(e) => update(r.line, { [c]: e.target.value })}
                          />
                        ) : (
                          <span className="block max-w-[180px] truncate" title={r[c]}>{r[c] || <span className="text-faint">—</span>}</span>
                        )}
                      </td>
                    ))}
                    <td className="px-2.5 py-1.5">
                      <Badge tone={ROW_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                      {r.status !== "ok" && r.status !== "skipped" ? <span className="mt-1 block max-w-[220px] text-muted">{r.detail}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-right">
                      <Button size="sm" variant="ghost" disabled={r.skip} onClick={() => setEditing(editing === r.line ? null : r.line)}>
                        {editing === r.line ? "Done" : "Fix"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { update(r.line, { skip: !r.skip }); setEditing(null); }}>
                        {r.skip ? "Include" : "Skip"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-start gap-2 text-[13.5px]">
            <input type="checkbox" className="mt-[3px] accent-[#151515]" checked={hold} onChange={(e) => setHold(e.target.checked)} />
            <span>
              <span className="font-medium">Hold invites</span>
              <span className="block text-muted">Founders are linked but not emailed. Send their invitations later with Send invites.</span>
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || counts.ok === 0} onClick={() => void onConfirm()}>
              <Upload className="size-3.5" aria-hidden="true" /> {busy ? "Importing…" : `Import ${counts.ok} startup${counts.ok === 1 ? "" : "s"}`}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={reset}>Cancel</Button>
          </div>
        </div>
      ) : null}

      {error ? <div className="mt-3"><Notice tone="error">{error}</Notice></div> : null}
      {outcomes ? (
        <div className="mt-4 grid gap-2">
          <Notice tone={outcomes.some((o) => o.status === "failed") ? "error" : "ok"}>
            {outcomes.length} startup{outcomes.length === 1 ? "" : "s"} imported. Invitations: {summariseOutcomes(outcomes)}
          </Notice>
          <ul className="max-h-60 overflow-y-auto rounded-[8px] border border-line text-[12.5px]" aria-label="Import results">
            {outcomes.map((o) => (
              <li key={o.line} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line px-3 py-1.5 last:border-b-0">
                <Badge tone={OUTCOME_TONE[o.status]}>{o.status[0]!.toUpperCase() + o.status.slice(1)}</Badge>
                <span className="font-medium">{o.line}. {o.startupName}</span>
                <span className="text-muted">{o.email}</span>
                <span className="text-muted">{o.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

/** Releases every held invitation of the program. */
function SendInvites({ programId, held, onSent }: { programId: string; held: number; onSent: () => void }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<Result>(null);

  const onSend = async () => {
    setBusy(true);
    setResult(null);
    setProgress(0);
    try {
      const out = await releaseAll(() => releaseInvites(programId), (n) => setProgress(n));
      const failed = out.emails.some((e) => e.status === "failed") || !!out.error;
      setResult({
        tone: failed ? "error" : "ok",
        text: `${describeEmails(out.emails)}${out.remaining ? ` ${out.remaining} still held.` : ""}${out.error ? ` ${out.error}` : ""}`,
      });
    } catch (e) {
      setResult({ tone: "error", text: message(e) });
    } finally {
      setBusy(false);
      setProgress(null);
      onSent();
    }
  };

  if (!held && !result) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
      <div>
        <h2 className="text-[17px] font-medium tracking-[-0.02em]">Founder invitations</h2>
        <p className="mt-0.5 text-[13px] text-muted">
          {held ? `${held} invitation${held === 1 ? " is" : "s are"} held and not yet sent.` : "No invitations are held."}
        </p>
      </div>
      <Button size="sm" disabled={busy || held === 0} onClick={() => void onSend()}>
        <Send className="size-3.5" aria-hidden="true" /> {busy ? `Sending… ${progress ?? 0} done` : `Send invites${held ? ` (${held})` : ""}`}
      </Button>
      {result ? <div className="w-full"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </Card>
  );
}

/**
 * One founder on a startup card: their invitation status, Resend and, for managers and customer
 * admins, Remove. Remove opens a confirmation under the line; Cancel puts focus back on Remove.
 */
function FounderLine({
  startupId,
  startupName,
  founder,
  invite,
  inviteUnknown,
  founderCount,
  canRemove,
  onChanged,
  onRemoved,
}: {
  startupId: string;
  startupName: string;
  founder: Person;
  invite: FounderInvite | undefined;
  /** The invitation statuses failed to load: show no badge rather than a guessed "Not invited". */
  inviteUnknown: boolean;
  founderCount: number;
  canRemove: boolean;
  onChanged: () => void;
  onRemoved: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const confirmText = useRef<HTMLParagraphElement>(null);
  const wasConfirming = useRef(false);
  const hintId = useId();
  const confirmId = useId();
  const blocked = removeBlockedReason(founderCount);
  const status = invite?.status ?? "none";
  const badge = inviteBadgeStatus(invite, inviteUnknown);

  useEffect(() => {
    if (confirming) confirmText.current?.focus();
    else if (wasConfirming.current) removeButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const onRemove = async () => {
    setRemoving(true);
    setResult(null);
    try {
      const left = await removeFounder(startupId, founder.id);
      onRemoved(removeResultText(founder, left));
    } catch (e) {
      setResult({ tone: "error", text: message(e) });
      setRemoving(false);
    }
  };
  const onResend = async () => {
    if (!founder.email) return;
    setBusy(true);
    setResult(null);
    try {
      setResult({ tone: "ok", text: describeEmails(await inviteFounder(startupId, founder.email, founder.name)) });
      onChanged();
    } catch (e) {
      setResult({ tone: "error", text: message(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <span className="font-medium">{founder.name || founder.email}</span>
        {founder.name && founder.email ? <span className="text-muted">{founder.email}</span> : null}
        {badge ? <Badge tone={INVITE_TONE[badge]} title={invite?.detail ?? undefined}>{INVITE_LABEL[badge]}</Badge> : null}
        <Button size="sm" variant="ghost" disabled={busy || !founder.email} onClick={() => void onResend()}>
          {busy ? "Sending…" : status === "held" ? "Send now" : "Resend"}
        </Button>
        {canRemove ? (
          <>
            <Button
              ref={removeButton}
              size="sm"
              variant="ghost"
              aria-disabled={blocked ? true : undefined}
              aria-describedby={blocked ? hintId : undefined}
              aria-expanded={blocked ? undefined : confirming}
              aria-controls={confirming ? confirmId : undefined}
              className={blocked ? "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted" : undefined}
              onClick={() => (blocked ? undefined : setConfirming((c) => !c))}
            >
              Remove<span className="sr-only"> {founderLabel(founder)}</span>
            </Button>
            {blocked ? <span id={hintId} className="text-[12.5px] text-muted">{blocked}</span> : null}
          </>
        ) : null}
      </div>
      {confirming && !blocked ? (
        <div id={confirmId} className="grid gap-2.5 rounded-[8px] border border-danger/30 bg-danger/5 p-3">
          <p ref={confirmText} tabIndex={-1} className="text-[13px] outline-none">
            {removeConfirmText(founder, startupName)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={removing} onClick={() => setConfirming(false)}>Cancel</Button>
            <Button size="sm" variant="danger" disabled={removing} onClick={() => void onRemove()}>
              {removing ? "Removing…" : `Remove ${founderLabel(founder)}`}
            </Button>
          </div>
        </div>
      ) : null}
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
    </li>
  );
}

function StartupCard({
  startup,
  invites,
  invitesFailed,
  canDelete,
  canRemove,
  onChanged,
}: {
  startup: StartupRow;
  invites: Map<string, FounderInvite>;
  invitesFailed: boolean;
  canDelete: boolean;
  canRemove: boolean;
  onChanged: () => void;
}) {
  const { label: cpLabel, types: cpTypes } = useCheckpoints();
  const [panel, setPanel] = useState<null | "invite" | "reopen" | "delete">(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [reopenId, setReopenId] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const inviteButton = useRef<HTMLButtonElement>(null);
  const inviteEmail = useRef<HTMLInputElement>(null);
  const ordered = startup.checkpoints.filter((c) => cpTypes.includes(c.type)).sort((a, b) => CHECKPOINT_ORDER.indexOf(a.type) - CHECKPOINT_ORDER.indexOf(b.type));
  const reopenable = ordered.filter((c) => c.status === "submitted" || c.status === "reviewed");

  const run = async (work: () => Promise<string>, after?: (ok: boolean) => void) => {
    setBusy(true);
    setResult(null);
    let ok = false;
    try {
      setResult({ tone: "ok", text: await work() });
      setPanel(null);
      ok = true;
      onChanged();
    } catch (err) {
      setResult({ tone: "error", text: message(err) });
      // "Reopened, but the emails could not be sent": the change is real, so show it.
      if (err instanceof EmailsNotSent) {
        setPanel(null);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
    after?.(ok);
  };

  // Clears the invite form after a successful invite and keeps it after a failure (invite-form.ts).
  const afterInviteSent = (ok: boolean) => {
    const next = afterInvite(ok, { email, name });
    setEmail(next.fields.email);
    setName(next.fields.name);
    // After the form closes (success) focus returns to its button; after a failure, to the email.
    setTimeout(() => (next.focus === "invite-button" ? inviteButton.current : inviteEmail.current)?.focus(), 0);
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-medium tracking-[-0.02em]"><Link to={`/manager/startups/${startup.enrollmentId}`} className="underline-offset-2 hover:underline">{startup.name}</Link></h3>
          <p className="mt-0.5 text-[13px] text-muted">
            {startup.sector ? startup.sector : null}
            {!startup.founders.length ? `${startup.sector ? " · " : ""}No founder invited yet` : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button ref={inviteButton} size="sm" variant="secondary" onClick={() => setPanel(panel === "invite" ? null : "invite")}>Invite founder</Button>
          {reopenable.length ? <Button size="sm" variant="secondary" onClick={() => { setReopenId(reopenable[reopenable.length - 1]!.id); setPanel(panel === "reopen" ? null : "reopen"); }}>Reopen</Button> : null}
          <Button size="sm" variant="ghost" onClick={() => void exportStartup(startup.startupId, startup.name).catch((e) => setResult({ tone: "error", text: message(e) }))}>Export data</Button>
          {canDelete ? <Button size="sm" variant="ghost" onClick={() => setPanel(panel === "delete" ? null : "delete")}>Delete</Button> : null}
        </div>
      </div>

      {startup.founders.length ? (
        <>
          <p className="mt-3 text-[12.5px] text-muted">{founderPlaces(startup.founders.length)}</p>
          <ul className="mt-1.5 grid gap-1.5" aria-label={`Founders of ${startup.name}`}>
            {startup.founders.map((f) => (
              <FounderLine
                key={f.id}
                startupId={startup.startupId}
                startupName={startup.name}
                founder={f}
                invite={invites.get(`${startup.startupId}:${f.id}`)}
                inviteUnknown={invitesFailed}
                founderCount={startup.founders.length}
                canRemove={canRemove}
                onChanged={onChanged}
                onRemoved={(text) => {
                  setResult({ tone: "ok", text });
                  onChanged();
                }}
              />
            ))}
          </ul>
        </>
      ) : null}

      <ul className="mt-4 grid gap-2 sm:grid-cols-3">
        {ordered.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 rounded-[8px] border border-line px-3 py-2">
            <span className="text-[13px] font-medium">{cpLabel(c.type)}</span>
            <span className="flex items-center gap-2">
              <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
              <Link to={`/manager/startups/${startup.enrollmentId}/assessment/${c.type}`} className="text-[12.5px] text-muted underline-offset-2 hover:text-ink hover:underline">
                {c.status === "submitted" || c.status === "reviewed" ? "View" : "Fill in"}
              </Link>
            </span>
          </li>
        ))}
      </ul>

      {panel === "invite" ? (
        <form
          className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => { e.preventDefault(); void run(async () => `Founder invited. ${describeEmails(await inviteFounder(startup.startupId, email, name))}`, afterInviteSent); }}
        >
          <Input ref={inviteEmail} className="field-sm" type="email" required placeholder="Founder email" aria-label={`Founder email for ${startup.name}`} value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input className="field-sm" placeholder="Name (optional)" aria-label="Founder name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="sm" type="submit" disabled={busy || !email.includes("@")}>{busy ? "Inviting…" : "Send invitation"}</Button>
        </form>
      ) : null}

      {panel === "reopen" ? (
        <form
          className="mt-4 grid gap-3 border-t border-line pt-4"
          onSubmit={(e) => { e.preventDefault(); void run(async () => `Reopened. ${describeEmails(await reopenCheckpoint(reopenId, note))}`); }}
        >
          <div className="flex flex-wrap gap-1.5">
            {reopenable.map((c) => (
              <button key={c.id} type="button" aria-pressed={reopenId === c.id} onClick={() => setReopenId(c.id)} className={`pill h-8 cursor-pointer px-3 text-[12.5px] ${reopenId === c.id ? "border-ink bg-ink text-white" : ""}`}>
                {cpLabel(c.type)}
              </button>
            ))}
          </div>
          <div>
            <Label htmlFor={`reopen-${startup.enrollmentId}`}>Note to the founders (optional)</Label>
            <Textarea id={`reopen-${startup.enrollmentId}`} className="min-h-[70px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should they change?" />
          </div>
          <div><Button size="sm" type="submit" disabled={busy}>{busy ? "Reopening…" : "Reopen and email founders"}</Button></div>
        </form>
      ) : null}

      {panel === "delete" ? (
        <form
          className="mt-4 grid gap-3 border-t border-line pt-4"
          onSubmit={(e) => { e.preventDefault(); void run(async () => { await deleteStartup(startup.startupId); return "Deleted."; }); }}
        >
          <Notice tone="error">This permanently deletes {startup.name}: every answer, evidence file, score and override, in every program. It cannot be undone. Export the data first if you may need it.</Notice>
          <div>
            <Label htmlFor={`del-${startup.enrollmentId}`}>Type the startup name to confirm</Label>
            <Input id={`del-${startup.enrollmentId}`} className="field-sm" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
          <div><Button size="sm" variant="danger" type="submit" disabled={busy || typed.trim() !== startup.name}>{busy ? "Deleting…" : "Delete permanently"}</Button></div>
        </form>
      ) : null}

      {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </Card>
  );
}
