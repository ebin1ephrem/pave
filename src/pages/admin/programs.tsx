import { Layers } from "lucide-react";
import { useState, type FormEvent } from "react";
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
  inviteManagers,
  MAX_MANAGERS_PER_PROGRAM,
  parseEmailList,
  parseSectorTags,
  summariseInvites,
  type InviteRow,
  type InviteStatus,
  type NewProgramForm,
} from "@/ops/programs";

const EMPTY: NewProgramForm = { tenantId: "", name: "", startDate: "", endDate: "", tags: "", managers: "" };
const TONE: Record<InviteStatus, BadgeTone> = { sent: "ok", skipped: "warn", failed: "danger" };
const LABEL: Record<InviteStatus, string> = { sent: "Sent", skipped: "Skipped", failed: "Failed" };
const date = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Super admin only: create a program for an organisation and invite its managers. */
export default function AdminPrograms() {
  const tenants = useLoad("tenants", listTenants);
  const [form, setForm] = useState<NewProgramForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const programs = useLoad(form.tenantId || null, () => listPrograms(form.tenantId));
  const managerCount = parseEmailList(form.managers).length;

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkProgramForm(form);
    if (problem) return setResult({ tone: "error", text: problem });
    setBusy(true);
    setResult(null);
    setInvites([]);
    let programId: string;
    try {
      programId = await createProgram(form.tenantId, {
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
      (email) => inviteManager(form.tenantId, email, "", programId),
      (row) => setInvites((r) => [...r, row]),
    );
    setResult({ tone: "ok", text: `Program “${form.name.trim()}” created.${rows.length ? ` Invitations: ${summariseInvites(rows)}` : ""}` });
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
          <form onSubmit={onCreate} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-tenant">Organisation</Label>
              <Select id="ap-tenant" required value={form.tenantId} onChange={(e) => { setForm({ ...form, tenantId: e.target.value }); setInvites([]); setResult(null); }}>
                <option value="">{tenants.loading ? "Loading…" : "Choose an organisation"}</option>
                {(tenants.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <Label htmlFor="ap-name">Program name</Label>
              <Input id="ap-name" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="ap-start">Start date</Label>
              <Input id="ap-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="ap-end">End date</Label>
              <Input id="ap-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-tags">Sector tags</Label>
              <Input id="ap-tags" placeholder="agritech, medtech" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
              <Hint className="mt-1.5">Separate tags with commas.</Hint>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="ap-managers">Manager emails (optional)</Label>
              <Textarea id="ap-managers" rows={3} value={form.managers} onChange={(e) => setForm({ ...form, managers: e.target.value })} />
              <Hint className="mt-1.5">
                One per line, or separated by commas. Each person is invited by email and assigned to this program. Up to {MAX_MANAGERS_PER_PROGRAM} at a time
                {managerCount ? ` (${managerCount} entered)` : ""}.
              </Hint>
            </div>
            <div>
              <Button type="submit" disabled={busy || !form.tenantId || !form.name.trim()}>{busy ? "Working…" : "Create program"}</Button>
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
                    <p className="mt-1 text-[13px] text-muted">{date(p.start_date)} to {date(p.end_date)}</p>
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
