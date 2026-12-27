import { Layers } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AdminProgramControls } from "@/components/programs/admin-program-controls";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint, Input, Label, Select, Textarea } from "@/components/ui/input";
import { useLoad } from "@/lib/use-load";
import { useSession } from "@/auth/session";
import { createProgram, inviteManager, listPrograms, listTenants, type ProgramRow } from "@/ops/api";
import {
  checkProgramForm,
  firstErrorField,
  formatIsoDate,
  inviteManagers,
  isIsoDate,
  MAX_MANAGERS_PER_PROGRAM,
  parseEmailList,
  parseSectorTags,
  planManagerInvites,
  programDateWarnings,
  savedDateMismatch,
  summariseInvites,
  todayIso,
  type FieldErrors,
  type InviteRow,
  type InviteStatus,
  type NewProgramForm,
  type ProgramField,
} from "@/ops/programs";

const EMPTY: NewProgramForm = { tenantId: "", name: "", startDate: "", endDate: "", tags: "", managers: "" };
const TONE: Record<InviteStatus, BadgeTone> = { sent: "ok", skipped: "warn", failed: "danger" };
const LABEL: Record<InviteStatus, string> = { sent: "Sent", skipped: "Skipped", failed: "Failed" };

/** The message under a field, tied to it with aria-describedby. */
function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="mt-1.5 text-[12.5px] text-danger">{text}</p> : null;
}

/** Status list for invitations, one line per address. */
function InviteList({ rows, label }: { rows: InviteRow[]; label: string }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-3 grid gap-1.5" aria-label={label} aria-live="polite">
      {rows.map((r) => (
        <li key={r.email} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13.5px]">
          <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
          <span className="font-medium">{r.email}</span>
          <span className="text-muted">{r.detail}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Add manager" on a program card: invites each address through the invite_manager action (the
 * server checks the address, assigns the person to the program and sends the email), shows how each
 * one went, then reloads the cards so the Managers line is current.
 */
function AddManagers({ program, tenantId, onDone }: { program: ProgramRow; tenantId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<InviteRow[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const boxId = `am-${program.id}`;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const plan = planManagerInvites(text, program.managers.map((m) => m.email));
    if ("error" in plan) {
      setError(plan.error);
      boxRef.current?.focus();
      return;
    }
    setError(null);
    setSummary(null);
    setRows(plan.skipped);
    setBusy(true);
    const sent = await inviteManagers(
      plan.toInvite,
      (email) => inviteManager(tenantId, email, "", program.id),
      (row) => setRows((r) => [...r, row]),
    );
    setSummary(summariseInvites([...plan.skipped, ...sent]));
    setText("");
    setBusy(false);
    if (sent.length) onDone();
  };

  if (!open) {
    return (
      <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setOpen(true)}>
        Add manager
      </Button>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="mt-3 grid gap-2">
      <Label htmlFor={boxId}>Manager emails</Label>
      <Textarea
        id={boxId}
        ref={boxRef}
        rows={2}
        value={text}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${boxId}-error` : undefined}
        onChange={(e) => { setText(e.target.value); setError(null); }}
      />
      <FieldError id={`${boxId}-error`} text={error ?? undefined} />
      <Hint>One or more, separated by commas or new lines. Up to {MAX_MANAGERS_PER_PROGRAM} at a time.</Hint>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>{busy ? "Inviting…" : "Invite"}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(false); setText(""); setError(null); setRows([]); setSummary(null); }}>
          Close
        </Button>
      </div>
      {summary ? <p className="text-[13px] text-muted" role="status">Invitations: {summary}</p> : null}
      <InviteList rows={rows} label={`Manager invitations for ${program.name}`} />
    </form>
  );
}

/** Super admin only: create a program for an organisation and invite its managers. */
export default function AdminPrograms() {
  const tenants = useLoad("tenants", listTenants);
  const isSuperAdmin = useSession().user?.role === "merstra_admin";
  const [form, setForm] = useState<NewProgramForm>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  /** The last status, organisation or delete change, shown above the list. */
  const [changed, setChanged] = useState<string | null>(null);
  const programs = useLoad(form.tenantId || null, () => listPrograms(form.tenantId));
  const managerCount = parseEmailList(form.managers).length;
  const dateWarnings = programDateWarnings(form.startDate, form.endDate, todayIso());
  const fieldRefs = useRef<Partial<Record<ProgramField, HTMLElement | null>>>({});
  const bind = (field: ProgramField) => ({
    ref: (el: HTMLElement | null) => void (fieldRefs.current[field] = el),
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `ap-${field}-error` : undefined,
  });
  /** Changing a field clears its own message; the others stay until the next press. */
  const set = (field: keyof NewProgramForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field as ProgramField]: _gone, ...rest }) => rest);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    const found = checkProgramForm(form);
    setErrors(found);
    const first = firstErrorField(found);
    if (first) {
      setResult({ tone: "error", text: "The program was not created. Fix the highlighted fields." });
      fieldRefs.current[first]?.focus();
      return;
    }
    setBusy(true);
    setResult(null);
    setInvites([]);
    let saved: Awaited<ReturnType<typeof createProgram>>;
    try {
      saved = await createProgram(form.tenantId, {
        name: form.name,
        start_date: form.startDate,
        end_date: form.endDate,
        sector_tags: parseSectorTags(form.tags),
      });
    } catch (err) {
      setBusy(false);
      return setResult({ tone: "error", text: err instanceof Error ? err.message : "The program could not be created." });
    }
    // The program exists now. Each manager is invited on its own, and their status shows as it comes in.
    const rows = await inviteManagers(
      parseEmailList(form.managers),
      (email) => inviteManager(form.tenantId, email, "", saved.id),
      (row) => setInvites((r) => [...r, row]),
    );
    const invited = rows.length ? ` Invitations: ${summariseInvites(rows)}` : "";
    const mismatch = savedDateMismatch(form, saved);
    setResult(
      mismatch
        ? { tone: "error", text: `Program “${form.name.trim()}” was created, but ${mismatch[0]!.toLowerCase()}${mismatch.slice(1)}${invited}` }
        : { tone: "ok", text: `Program “${form.name.trim()}” created, ${formatIsoDate(saved.start_date)} to ${formatIsoDate(saved.end_date)}.${invited} Reload the page to see it in the program bar.` },
    );
    setForm({ ...EMPTY, tenantId: form.tenantId });
    setBusy(false);
    programs.reload();
  };

  return (
    <AppShell>
      <PageHeader title="Programs" description="Create a program for an organisation and invite the managers who will run it. Only Merstra can create programs." />
      <PageBody className="grid gap-6">
        <Card className="p-5">
          <h2 className="text-[17px] font-medium tracking-[-0.02em]">New program</h2>
          {/* noValidate: our own messages replace the browser's, so every missing field is named at once. */}
          <form onSubmit={onCreate} noValidate className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-tenant">Organisation</Label>
              <Select id="ap-tenant" required {...bind("tenantId")} value={form.tenantId} onChange={(e) => { set("tenantId", e.target.value); setInvites([]); setResult(null); setChanged(null); }}>
                <option value="">{tenants.loading ? "Loading…" : "Choose an organisation"}</option>
                {(tenants.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
              {tenants.data && tenants.data.length === 0 ? (
                <Hint className="mt-1.5">
                  Create an organisation on <Link to="/admin" className="text-ink underline underline-offset-2">Tenants</Link> first.
                </Hint>
              ) : null}
              <FieldError id="ap-tenantId-error" text={errors.tenantId} />
              {tenants.error ? (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Notice tone="error">The organisations could not be loaded, so there is nothing to choose. Check your connection and try again.</Notice>
                  <Button type="button" size="sm" variant="secondary" onClick={tenants.reload}>Try again</Button>
                </div>
              ) : null}
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <Label htmlFor="ap-name">Program name</Label>
              <Input id="ap-name" required maxLength={200} {...bind("name")} value={form.name} onChange={(e) => set("name", e.target.value)} />
              <FieldError id="ap-name-error" text={errors.name} />
            </div>
            <div>
              <Label htmlFor="ap-start">Start date</Label>
              <Input id="ap-start" type="date" required {...bind("startDate")} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
              <FieldError id="ap-startDate-error" text={errors.startDate} />
              {/* Spelled out so a swapped day and month is visible before saving. */}
              {isIsoDate(form.startDate) ? <Hint className="mt-1.5">{formatIsoDate(form.startDate)}</Hint> : null}
            </div>
            <div>
              <Label htmlFor="ap-end">End date</Label>
              <Input id="ap-end" type="date" required {...bind("endDate")} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} />
              <FieldError id="ap-endDate-error" text={errors.endDate} />
              {isIsoDate(form.endDate) ? <Hint className="mt-1.5">{formatIsoDate(form.endDate)}</Hint> : null}
            </div>
            {dateWarnings.length ? (
              <div className="grid gap-2 sm:col-span-2 lg:col-span-3">
                {dateWarnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
              </div>
            ) : null}
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-tags">Sector tags</Label>
              <Input id="ap-tags" placeholder="agritech, medtech" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
              <Hint className="mt-1.5">Separate tags with commas.</Hint>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-managers">Manager emails (optional)</Label>
              <Textarea id="ap-managers" rows={3} {...bind("managers")} value={form.managers} onChange={(e) => set("managers", e.target.value)} />
              <FieldError id="ap-managers-error" text={errors.managers} />
              <Hint className="mt-1.5">
                One per line, or separated by commas. Each person is invited by email and assigned to this program. Up to {MAX_MANAGERS_PER_PROGRAM} at a time
                {managerCount ? ` (${managerCount} entered)` : ""}.
              </Hint>
            </div>
            <div>
              {/* Only disabled while working: a press with fields missing explains what is missing. */}
              <Button type="submit" disabled={busy}>{busy ? "Working…" : "Create program"}</Button>
            </div>
          </form>
          {result ? <div className="mt-3"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
          {invites.length ? (
            <div className="mt-4 border-t border-line pt-1">
              <InviteList rows={invites} label="Manager invitations" />
            </div>
          ) : null}
        </Card>

        {!form.tenantId ? (
          <p className="text-[13.5px] text-muted">Choose an organisation to see its programs.</p>
        ) : null}
        {changed ? <Notice tone="ok">{changed}</Notice> : null}
        {form.tenantId ? (
          <LoadState loading={programs.loading} error={programs.error} onRetry={programs.reload}>
            {programs.data && programs.data.length === 0 ? (
              <EmptyState icon={Layers} title="No programs yet" body="This organisation has no programs. Create the first one above." />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {(programs.data ?? []).map((p) => (
                  <Card key={p.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-[17px] font-medium tracking-[-0.02em]">{p.name}</h3>
                      <Badge tone={p.status === "active" ? "ok" : "neutral"}>{p.status[0]!.toUpperCase() + p.status.slice(1)}</Badge>
                    </div>
                    <p className="mt-1 text-[13px] text-muted">{formatIsoDate(p.start_date)} to {formatIsoDate(p.end_date)}</p>
                    {p.sector_tags.length ? <div className="mt-3 flex flex-wrap gap-1.5">{p.sector_tags.map((t) => <span key={t} className="pill">{t}</span>)}</div> : null}
                    <p className="eyebrow mt-4">Managers</p>
                    <p className="mt-1.5 text-[13.5px] text-muted">{p.managers.length ? p.managers.map((m) => m.name || m.email).join(", ") : "None assigned"}</p>
                    {/* The route is already admin-only; this keeps the control off any other role's view of the page. */}
                    {isSuperAdmin ? <AddManagers program={p} tenantId={form.tenantId} onDone={programs.reload} /> : null}
                    {isSuperAdmin ? (
                      <AdminProgramControls
                        program={p}
                        tenantId={form.tenantId}
                        tenants={tenants.data ?? []}
                        onDone={(message) => {
                          setChanged(message);
                          programs.reload();
                        }}
                      />
                    ) : null}
                  </Card>
                ))}
              </div>
            )}
          </LoadState>
        ) : null}
      </PageBody>
    </AppShell>
  );
}
