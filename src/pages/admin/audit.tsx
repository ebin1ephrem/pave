import { ScrollText } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { describeAccess } from "@/admin/access";
import { ACTION_OPTIONS, describeAudit, nextAuditQuery, PAGE_SIZE, TABLE_OPTIONS, type AuditFilters, type AuditQuery } from "@/admin/audit";
import { findPeople, loadAccessPage, loadAuditPage, type AccessPage, type AuditPage } from "@/admin/audit-api";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Tab = "audit" | "access";

interface Form {
  who: string;
  action: string;
  table: string;
  from: string;
  to: string;
}
const BLANK: Form = { who: "", action: "", table: "", from: "", to: "" };

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Merstra admins only: every audit row as a sentence, and the admin access log. Never raw values. */
export default function AdminAudit({ initialError = null }: { /** For tests: render a failed load. */ initialError?: string | null }) {
  const [tab, setTab] = useState<Tab>("audit");
  const [form, setForm] = useState<Form>(BLANK);
  const [query, setQuery] = useState<AuditQuery<Form>>({ filters: BLANK, run: 0 });
  const applied = query.filters;
  const [page, setPage] = useState(0);
  const [data, setData] = useState<AuditPage | AccessPage | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const actors = applied.who.trim() ? await findPeople(applied.who) : null;
      if (tab === "audit") {
        const filters: AuditFilters = { actors, action: applied.action, table: applied.table, from: applied.from, to: applied.to };
        return loadAuditPage(filters, page);
      }
      return loadAccessPage({ admins: actors, from: applied.from, to: applied.to }, page);
    })()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message || "The log could not be loaded.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, query, page]);

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const onApply = (e: FormEvent) => {
    e.preventDefault();
    setPage(0);
    setQuery((q) => nextAuditQuery(q, form));
  };
  const onClear = () => {
    setForm(BLANK);
    setQuery((q) => nextAuditQuery(q, BLANK));
    setPage(0);
  };
  const retry = () => setQuery((q) => nextAuditQuery(q, q.filters));
  const switchTab = (t: Tab) => {
    setTab(t);
    setPage(0);
    setData(null);
  };

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = total ? page * PAGE_SIZE + 1 : 0;
  const last = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Merstra admin"
        title="Audit"
        description="Who did what, newest first. Each row is written as a sentence from ids only; stored values are never shown here."
      />
      <PageBody className="grid gap-5">
        <div role="tablist" aria-label="Log" className="flex gap-1 border-b border-line">
          {(
            [
              ["audit", "Audit log"],
              ["access", "Admin access log"],
            ] as const
          ).map(([t, label]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => switchTab(t)}
              className={cn(
                "-mb-px cursor-pointer border-b-2 px-3 py-2 text-[14px]",
                tab === t ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={onApply} className="grid gap-3 rounded-[12px] border border-line bg-canvas p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_0.8fr_0.8fr_auto]">
          <div>
            <Label htmlFor="audit-who">Who</Label>
            <Input id="audit-who" placeholder="Name contains…" value={form.who} onChange={(e) => set("who", e.target.value)} />
          </div>
          {tab === "audit" ? (
            <>
              <div>
                <Label htmlFor="audit-action">Action</Label>
                <Select id="audit-action" value={form.action} onChange={(e) => set("action", e.target.value)}>
                  <option value="">Any action</option>
                  {ACTION_OPTIONS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="audit-table">Table</Label>
                <Select id="audit-table" value={form.table} onChange={(e) => set("table", e.target.value)}>
                  <option value="">Any table</option>
                  {TABLE_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                  <option value="profiles">profiles (invitations)</option>
                </Select>
              </div>
            </>
          ) : (
            <div className="hidden lg:col-span-2 lg:block" />
          )}
          <div>
            <Label htmlFor="audit-from">From</Label>
            <Input id="audit-from" type="date" value={form.from} onChange={(e) => set("from", e.target.value)} />
          </div>
          <div>
            <Label htmlFor="audit-to">To</Label>
            <Input id="audit-to" type="date" value={form.to} onChange={(e) => set("to", e.target.value)} />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm">Apply</Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClear}>Clear</Button>
          </div>
        </form>

        {error ? (
          <LoadState loading={false} error={error} onRetry={retry}>
            {null}
          </LoadState>
        ) : loading && !data ? (
          <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>
        ) : !data || data.rows.length === 0 ? (
          // With no filters set, an empty list means nothing has happened yet, not a filter miss.
          <EmptyState icon={ScrollText} title="Nothing to show" body={Object.values(applied).every((v) => !v.trim()) ? "Nothing has been recorded yet." : "No rows match these filters."} />
        ) : (
          <>
            <ol className={cn("divide-y divide-line rounded-[12px] border border-line bg-canvas", loading && "opacity-60")} aria-busy={loading}>
              {tab === "audit"
                ? (data as AuditPage).rows.map((r) => (
                    <li key={r.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[170px_1fr] sm:gap-4">
                      <time dateTime={r.at} className="text-[12.5px] text-muted tabular-nums">{when(r.at)}</time>
                      <span className="text-[14px]">{describeAudit(r, data.names)}</span>
                    </li>
                  ))
                : (data as AccessPage).rows.map((r) => (
                    <li key={r.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[170px_1fr] sm:gap-4">
                      <time dateTime={r.created_at} className="text-[12.5px] text-muted tabular-nums">{when(r.created_at)}</time>
                      <span className="text-[14px]">{describeAccess(r, data.names)}</span>
                    </li>
                  ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
              <span>
                {first}–{last} of {total}
              </span>
              <span className="flex items-center gap-2">
                <Button size="sm" variant="secondary" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>
                  Newer
                </Button>
                <span>
                  Page {page + 1} of {pages}
                </span>
                <Button size="sm" variant="secondary" disabled={page + 1 >= pages || loading} onClick={() => setPage((p) => p + 1)}>
                  Older
                </Button>
              </span>
            </div>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
