import { ChevronRight, Download, FileText, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useSession } from "@/auth/session";
import { BulkRun } from "@/components/reports/bulk-run";
import { StoredReportLine } from "@/components/reports/stored-report-line";
import { EmptyState } from "@/components/patterns/empty-state";
import { FilterChips } from "@/components/patterns/filter-chips";
import { LoadState, Notice } from "@/components/patterns/notice";
import { Pager, SearchField } from "@/components/patterns/pager";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type CheckpointType } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { useLoad } from "@/lib/use-load";
import { averageStage } from "@/manager/compute";
import { loadResults, type StartupResult } from "@/manager/results";
import { defaultCheckpoint, useCanManage } from "@/manager/shared";
import { deleteReport, deleteReports, downloadReport, generateCohortReport, generateStartupReport, listReports, type StoredReport } from "@/reports/api";
import { canDeleteProfiles, versionLabel } from "@/reports/retention";
import { filterStartups, matches, paginate, type PageSize, type ReportFilter, type SubmissionFilter } from "@/reports/listing";
import { groupReports, type ReportGroup } from "@/reports/versions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Profiles() {
  const { label: cpLabel, options: cpOptions } = useCheckpoints();
  const { user, programId } = useSession();
  const canManage = useCanManage();
  // Stored profiles are never lost: only a Merstra admin may delete one (docs/version-retention-spec.md).
  const canDelete = canDeleteProfiles(user?.role);
  const key = user?.preview || !programId ? null : programId;
  const { data, loading, error, reload } = useLoad(key, async () => ({ startups: (await loadResults({ programId: programId! }, canManage)).startups }));
  const stored = useLoad(key, () => listReports({ programId: programId! }));
  const program = user?.programs.find((p) => p.id === programId);
  const [picked, setPicked] = useState<CheckpointType | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  // Startup table: search, filters and page. Kept when the checkpoint changes.
  const [query, setQuery] = useState("");
  const [reportFilter, setReportFilter] = useState<ReportFilter | null>(null);
  const [submission, setSubmission] = useState<SubmissionFilter | null>(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(25);
  // Stored reports: their own search and page.
  const [rQuery, setRQuery] = useState("");
  const [rPage, setRPage] = useState(1);
  const [rSize, setRSize] = useState<PageSize>(25);

  const startups = data?.startups ?? [];
  const type = picked ?? defaultCheckpoint(startups);
  const reports = (stored.data ?? []).filter((r) => r.checkpoint_type === type);
  const groups = groupReports(reports);
  const latestBy = new Map(groups.map((g) => [g.key, g.latest]));
  const existing = new Set(reports.filter((r) => r.kind === "startup" && r.enrollment_id).map((r) => r.enrollment_id!));

  const rows = startups.map((s) => ({ s, name: s.name, submitted: !!s.checkpoints[type]?.dims, hasReport: existing.has(s.enrollmentId) }));
  const searched = filterStartups(rows, { query, report: null, submission: null });
  const matching = filterStartups(rows, { query, report: reportFilter, submission });
  const shown = paginate(matching, page, size);
  const matchingStartups = matching.map((r) => r.s);
  const readyAll = startups.filter((s) => s.checkpoints[type]?.dims);
  const readyMatching = matching.filter((r) => r.submitted).length;

  const nameOf = (enrollmentId: string | null) => startups.find((x) => x.enrollmentId === enrollmentId)?.name ?? null;
  const shownGroups = groups.filter((g) => matches(rQuery, g.key === "cohort" ? "Cohort summary" : nameOf(g.key), ...[g.latest, ...g.earlier].map((r) => r.code)));
  const rShown = paginate(shownGroups, rPage, rSize);
  const reportsOnPage = rShown.items.reduce((n, g) => n + 1 + g.earlier.length, 0);

  const run = async (id: string, work: () => Promise<string>) => {
    setBusy(id);
    setMessage(null);
    try {
      setMessage({ tone: "ok", text: await work() });
      stored.reload();
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Generation failed." });
      stored.reload();
    } finally {
      setBusy(null);
    }
  };

  const one = (s: StartupResult) =>
    run(s.enrollmentId, async () => {
      const r = await generateStartupReport(s, type);
      await downloadReport(r);
      return `Profile ${r.code} generated for ${s.name}.`;
    });

  const cohort = () =>
    run("cohort", async () => {
      const r = await generateCohortReport(startups, type);
      await downloadReport(r);
      return `Cohort summary ${r.code} generated.`;
    });

  const remove = (r: StoredReport) => {
    if (!window.confirm(`Delete report ${r.code}? Anyone holding this ID will no longer be able to download it.`)) return;
    void run(r.id, async () => {
      await deleteReport(r);
      return `Report ${r.code} deleted.`;
    });
  };

  const removeEarlier = (g: ReportGroup<StoredReport>, label: string) => {
    const n = g.earlier.length;
    const codes = g.earlier.map((r) => r.code).join(", ");
    if (!window.confirm(`Delete ${n} earlier version${n === 1 ? "" : "s"} of ${label}?\n\n${codes}\n\nAnyone holding one of these IDs will no longer be able to download it. The latest, ${g.latest.code}, is kept.`)) return;
    void run(`earlier:${g.key}`, async () => {
      const { deleted, failed } = await deleteReports(g.earlier);
      if (failed.length) throw new Error(`${deleted.length} of ${n} deleted. Not deleted: ${failed.map((f) => `${f.code} (${f.reason})`).join("; ")}`);
      return `${n} earlier version${n === 1 ? "" : "s"} of ${label} deleted. ${g.latest.code} is kept.`;
    });
  };

  const download = (r: StoredReport) => void downloadReport(r).catch((e) => setMessage({ tone: "error", text: e.message }));

  const reportRow = (r: StoredReport, title: React.ReactNode) => (
    <StoredReportLine report={r} title={title} busy={busy} canDelete={canDelete} onDownload={download} onDelete={remove} />
  );

  return (
    <AppShell>
      <PageHeader
        eyebrow={program ? `${program.name}${program.tenant ? ` · ${program.tenant}` : ""}` : undefined}
        title="Profiles"
        description="Venture Progression Profiles as PDFs, generated in your browser and stored with a report ID. Founders can download the profiles of their own startup."
        actions={
          canManage && startups.length ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={!!busy || readyAll.length === 0} onClick={cohort}>
                {busy === "cohort" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <FileText className="size-3.5" aria-hidden="true" />}
                Cohort summary
              </Button>
            </div>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        {!key ? (
          <EmptyState icon={FileText} title="No program selected" body="Choose a program in the bar above, or ask to be assigned to one." />
        ) : (
          <LoadState loading={loading} error={error} onRetry={reload}>
            {startups.length === 0 ? (
              <EmptyState icon={FileText} title="No startups in this program" body="Profiles can be generated once founders submit a checkpoint." />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="eyebrow w-[84px] shrink-0">Checkpoint</span>
                  <FilterChips label="Checkpoint" options={cpOptions} selected={[type]} onChange={(v) => v.length && setPicked(v[0]!)} />
                </div>

                <section aria-labelledby="startups-heading" className="grid gap-3">
                  <h2 id="startups-heading" className="sr-only">Startups</h2>
                  <div className="grid gap-3">
                    <SearchField
                      label="Search startups by name"
                      value={query}
                      onChange={(v) => {
                        setQuery(v);
                        setPage(1);
                      }}
                    />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <FilterChips<ReportFilter>
                        label={`Report for the ${cpLabel(type)}`}
                        options={[
                          { value: "has", label: "Has report", count: searched.filter((r) => r.hasReport).length },
                          { value: "none", label: "No report", count: searched.filter((r) => !r.hasReport).length },
                        ]}
                        selected={reportFilter ? [reportFilter] : []}
                        onChange={(v) => {
                          setReportFilter(v[0] ?? null);
                          setPage(1);
                        }}
                      />
                      <FilterChips<SubmissionFilter>
                        label={`${cpLabel(type)} submission`}
                        options={[
                          { value: "submitted", label: "Submitted", count: searched.filter((r) => r.submitted).length },
                          { value: "not_submitted", label: "Not submitted", count: searched.filter((r) => !r.submitted).length },
                        ]}
                        selected={submission ? [submission] : []}
                        onChange={(v) => {
                          setSubmission(v[0] ?? null);
                          setPage(1);
                        }}
                      />
                    </div>
                  </div>

                  {canManage ? (
                    <BulkRun
                      startups={matchingStartups}
                      type={type}
                      label={cpLabel(type)}
                      existing={existing}
                      filtered={matching.length !== startups.length}
                      disabled={!!busy || readyMatching === 0}
                      onRunning={(on) => setBusy(on ? "all" : null)}
                      onStored={stored.reload}
                      onCohort={cohort}
                    />
                  ) : null}
                  {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

                  <Pager label="Startups" page={shown} size={size} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />
                  {matching.length === 0 ? (
                    <p className="text-[13.5px] text-muted">No startups match the search and filters.</p>
                  ) : (
                    <Card className="overflow-hidden">
                      <table className="block w-full border-collapse text-left text-[13.5px] sm:table">
                        <caption className="sr-only">Profiles per startup at {cpLabel(type)}, {shown.from} to {shown.to} of {shown.total}</caption>
                        <thead className="hidden sm:table-header-group">
                          <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                            <th scope="col" className="px-4 py-3 font-semibold">Startup</th>
                            <th scope="col" className="px-4 py-3 font-semibold">Average stage</th>
                            <th scope="col" className="px-4 py-3 font-semibold">Latest profile</th>
                            <th scope="col" className="px-4 py-3 text-right font-semibold"><span className="sr-only">Actions</span></th>
                          </tr>
                        </thead>
                        <tbody className="block sm:table-row-group">
                          {shown.items.map(({ s }) => {
                            const dims = s.checkpoints[type]?.dims;
                            const latest = latestBy.get(s.enrollmentId);
                            return (
                              <tr key={s.enrollmentId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-b-0 sm:table-row sm:p-0">
                                <th scope="row" className="min-w-0 font-medium break-words sm:px-4 sm:py-3">
                                  <Link to={`/manager/startups/${s.enrollmentId}?checkpoint=${type}`} className="underline-offset-2 hover:underline">{s.name}</Link>
                                </th>
                                <td className="col-start-1 sm:table-cell sm:px-4 sm:py-3">
                                  <span className="text-muted sm:hidden">Average stage: </span>
                                  {dims ? averageStage(dims).toFixed(1) : <span className="text-muted">Not submitted</span>}
                                </td>
                                <td className="col-start-1 sm:table-cell sm:px-4 sm:py-3">
                                  {latest ? (
                                    <button type="button" className="text-left underline-offset-2 hover:underline" aria-label={`Download report ${latest.code} for ${s.name}`} onClick={() => download(latest)}>
                                      <span className="font-mono text-[12.5px] whitespace-nowrap">{latest.code}</span>
                                      <span className="block text-[12px] text-muted">{when(latest.generated_at)} · {versionLabel(latest.framework_version)}</span>
                                    </button>
                                  ) : (
                                    <span className="text-muted">No profile yet</span>
                                  )}
                                </td>
                                <td className="col-start-2 row-span-3 row-start-1 self-center text-right sm:table-cell sm:px-4 sm:py-3">
                                  {canManage && dims ? (
                                    <Button size="sm" variant="secondary" aria-label={`${latest ? "Regenerate" : "Generate"} the profile for ${s.name}`} disabled={!!busy} onClick={() => one(s)}>
                                      {busy === s.enrollmentId ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
                                      {latest ? "Regenerate" : "Generate"}
                                    </Button>
                                  ) : null}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </Card>
                  )}
                  {shown.pages > 1 ? <Pager where="bottom" label="Startups" page={shown} size={size} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} /> : null}
                </section>

                <section aria-labelledby="stored-heading" className="grid gap-3">
                  <div>
                    <h2 id="stored-heading" className="text-[17px] font-medium tracking-[-0.02em]">Stored reports</h2>
                    <p className="mt-1 text-[13.5px] text-muted">
                      The latest report per startup for the {cpLabel(type)}, newest first. A regenerated profile gets a new ID; earlier versions stay listed and downloadable. Each shows the framework version it was made under. Only a Merstra admin can delete a stored profile.
                    </p>
                  </div>
                  {/* A failed load must not read as "no reports": that invites regenerating ones that exist. */}
                  <LoadState loading={stored.loading} error={stored.error} onRetry={stored.reload}>
                    {groups.length === 0 ? (
                      <p className="text-[13.5px] text-muted">No reports for this checkpoint yet.</p>
                    ) : (
                      <>
                        <SearchField
                          label="Search stored reports by startup name or report ID"
                          placeholder="Search by startup or report ID"
                          value={rQuery}
                          onChange={(v) => {
                            setRQuery(v);
                            setRPage(1);
                          }}
                        />
                        <Pager
                          label="Stored reports"
                          page={rShown}
                          size={rSize}
                          onPage={setRPage}
                          onSize={(n) => { setRSize(n); setRPage(1); }}
                          back="Newer"
                          forward="Older"
                          extra={`${plural(reportsOnPage, "report")} on this page`}
                        />
                        {rShown.total === 0 ? (
                          <p className="text-[13.5px] text-muted">No stored reports match the search.</p>
                        ) : (
                          <Card>
                            <ul className="divide-y divide-line">
                              {rShown.items.map((g) => {
                                const name = g.key === "cohort" ? null : nameOf(g.key);
                                const label = g.key === "cohort" ? "the cohort summary" : name ?? "this startup";
                                const n = g.earlier.length;
                                return (
                                  <li key={g.key} className="grid gap-2 px-4 py-3">
                                    {reportRow(
                                      g.latest,
                                      <>
                                        {g.key === "cohort" ? <Badge tone="accent">Cohort summary</Badge> : <span className="min-w-0 font-medium break-words">{name ?? "Startup"}</span>}
                                        {n ? <Badge tone="dark">Latest</Badge> : null}
                                      </>,
                                    )}
                                    {n ? (
                                      <details className="group rounded-lg border border-line bg-subtle/40">
                                        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] text-muted select-none [&::-webkit-details-marker]:hidden">
                                          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
                                          Earlier versions ({n})
                                        </summary>
                                        <div className="grid gap-2 border-t border-line px-3 py-2.5">
                                          {g.earlier.map((r) => (
                                            <div key={r.id}>{reportRow(r, null)}</div>
                                          ))}
                                          {canDelete ? (
                                            <div className="pt-1">
                                              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => removeEarlier(g, label)}>
                                                {busy === `earlier:${g.key}` ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
                                                Delete earlier versions
                                              </Button>
                                            </div>
                                          ) : null}
                                        </div>
                                      </details>
                                    ) : null}
                                  </li>
                                );
                              })}
                            </ul>
                          </Card>
                        )}
                        {rShown.pages > 1 ? (
                          <Pager where="bottom" label="Stored reports" page={rShown} size={rSize} onPage={setRPage} onSize={(n) => { setRSize(n); setRPage(1); }} back="Newer" forward="Older" />
                        ) : null}
                      </>
                    )}
                  </LoadState>
                </section>
              </>
            )}
          </LoadState>
        )}
      </PageBody>
    </AppShell>
  );
}
