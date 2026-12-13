import { Layers } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint, Input, Label, Select, Textarea } from "@/components/ui/input";
import { useLoad } from "@/lib/use-load";
import { createProgram, inviteManager, listPrograms, listTenants } from "@/ops/api";
import {
  checkProgramForm,
  firstErrorField,
  formatIsoDate,
  inviteManagers,
  isIsoDate,
  MAX_MANAGERS_PER_PROGRAM,
  parseEmailList,
  parseSectorTags,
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

/** Super admin only: create a program for an organisation and invite its managers. */
export default function AdminPrograms() {
  const tenants = useLoad("tenants", listTenants);
  const [form, setForm] = useState<NewProgramForm>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [invites, setInvites] = useState<InviteRow[]>([]);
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
        : { tone: "ok", text: `Program “${form.name.trim()}” created, ${formatIsoDate(saved.start_date)} to ${formatIsoDate(saved.end_date)}.${invited}` },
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
              <Select id="ap-tenant" required {...bind("tenantId")} value={form.tenantId} onChange={(e) => { set("tenantId", e.target.value); setInvites([]); setResult(null); }}>
                <option value="">{tenants.loading ? "Loading…" : "Choose an organisation"}</option>
                {(tenants.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
              <FieldError id="ap-tenantId-error" text={errors.tenantId} />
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
            <ul className="mt-4 grid gap-1.5 border-t border-line pt-4" aria-label="Manager invitations" aria-live="polite">
              {invites.map((r) => (
                <li key={r.email} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13.5px]">
                  <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
                  <span className="font-medium">{r.email}</span>
                  <span className="text-muted">{r.detail}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        {form.tenantId ? (
          <LoadState loading={programs.loading} error={programs.error}>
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
