import { Download, FileText, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { FilterChips } from "@/components/patterns/filter-chips";
import { LoadState, Notice } from "@/components/patterns/notice";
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
import { deleteReport, downloadReport, generateCohortReport, generateStartupReport, listReports, type StoredReport } from "@/reports/api";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Profiles() {
  const { label: cpLabel, options: cpOptions } = useCheckpoints();
  const { user, programId } = useSession();
  const canManage = useCanManage();
  const key = user?.preview || !programId ? null : programId;
  const { data, loading, error } = useLoad(key, async () => ({ startups: (await loadResults({ programId: programId! }, canManage)).startups }));
  const stored = useLoad(key, () => listReports({ programId: programId! }));
  const program = user?.programs.find((p) => p.id === programId);
  const [picked, setPicked] = useState<CheckpointType | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const startups = data?.startups ?? [];
  const type = picked ?? defaultCheckpoint(startups);
  const reports = (stored.data ?? []).filter((r) => r.checkpoint_type === type);
  const latestFor = (enrollmentId: string | null) => reports.find((r) => r.enrollment_id === enrollmentId && (enrollmentId ? r.kind === "startup" : r.kind === "cohort"));
  const ready = startups.filter((s) => s.checkpoints[type]?.dims);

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
      setProgress(null);
    }
  };

  const one = (s: StartupResult) =>
    run(s.enrollmentId, async () => {
      const r = await generateStartupReport(s, type);
      await downloadReport(r);
      return `Profile ${r.code} generated for ${s.name}.`;
    });

  const all = () =>
    run("all", async () => {
      const failed: string[] = [];
      setProgress({ done: 0, total: ready.length });
      for (const [i, s] of ready.entries()) {
        try {
          await generateStartupReport(s, type);
        } catch (e) {
          failed.push(`${s.name}: ${e instanceof Error ? e.message : "failed"}`);
        }
        setProgress({ done: i + 1, total: ready.length });
      }
      if (failed.length) throw new Error(`${ready.length - failed.length} of ${ready.length} generated. Failed: ${failed.join("; ")}`);
      return `${ready.length} profiles generated. Download them from the list below.`;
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

  return (
    <AppShell>
      <PageHeader
        eyebrow={program ? `${program.name}${program.tenant ? ` · ${program.tenant}` : ""}` : undefined}
        title="Profiles"
        description="Venture Progression Profiles as PDFs, generated in your browser and stored with a report ID. Founders can download the profiles of their own startup."
        actions={
          canManage && startups.length ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={!!busy || ready.length === 0} onClick={cohort}>
                {busy === "cohort" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <FileText className="size-3.5" aria-hidden="true" />}
                Cohort summary
              </Button>
              <Button size="sm" disabled={!!busy || ready.length === 0} onClick={all}>
                {busy === "all" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <FileText className="size-3.5" aria-hidden="true" />}
                {progress ? `Generating ${progress.done} / ${progress.total}` : `Generate all (${ready.length})`}
              </Button>
            </div>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        {!key ? (
          <EmptyState icon={FileText} title="No program selected" body="Choose a program in the bar above, or ask to be assigned to one." />
        ) : (
          <LoadState loading={loading} error={error}>
            {startups.length === 0 ? (
              <EmptyState icon={FileText} title="No startups in this program" body="Profiles can be generated once founders submit a checkpoint." />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="eyebrow w-[84px] shrink-0">Checkpoint</span>
                  <FilterChips label="Checkpoint" options={cpOptions} selected={[type]} onChange={(v) => v.length && setPicked(v[0]!)} />
                </div>
                {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

                <Card className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-[13.5px]">
                    <caption className="sr-only">Profiles per startup at {cpLabel(type)}</caption>
                    <thead>
                      <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                        <th scope="col" className="px-4 py-3 font-semibold">Startup</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Average stage</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Latest profile</th>
                        <th scope="col" className="px-4 py-3 text-right font-semibold"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {startups.map((s) => {
                        const dims = s.checkpoints[type]?.dims;
                        const latest = latestFor(s.enrollmentId);
                        return (
                          <tr key={s.enrollmentId} className="border-b border-line last:border-b-0">
                            <th scope="row" className="px-4 py-3 font-medium">
                              <Link to={`/manager/startups/${s.enrollmentId}?checkpoint=${type}`} className="underline-offset-2 hover:underline">{s.name}</Link>
                            </th>
                            <td className="px-4 py-3">{dims ? averageStage(dims).toFixed(1) : <span className="text-muted">Not submitted</span>}</td>
                            <td className="px-4 py-3">
                              {latest ? (
                                <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => void downloadReport(latest).catch((e) => setMessage({ tone: "error", text: e.message }))}>
                                  <span className="font-mono text-[12.5px]">{latest.code}</span>
                                  <span className="block text-[12px] text-muted">{when(latest.generated_at)}</span>
                                </button>
                              ) : (
                                <span className="text-muted">None yet</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {canManage && dims ? (
                                <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => one(s)}>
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

                <section className="grid gap-3">
                  <div>
                    <h2 className="text-[17px] font-medium tracking-[-0.02em]">Stored reports</h2>
                    <p className="mt-1 text-[13.5px] text-muted">
                      Every report generated for the {cpLabel(type)}, newest first. A regenerated profile gets a new ID; earlier ones stay until deleted.
                    </p>
                  </div>
                  {reports.length === 0 ? (
                    <p className="text-[13.5px] text-muted">No reports for this checkpoint yet.</p>
                  ) : (
                    <Card>
                      <ul className="divide-y divide-line">
                        {reports.map((r) => {
                          const s = startups.find((x) => x.enrollmentId === r.enrollment_id);
                          return (
                            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]">
                              <span className="font-mono text-[12.5px]">{r.code}</span>
                              <Badge tone={r.kind === "cohort" ? "accent" : "neutral"}>{r.kind === "cohort" ? "Cohort summary" : s?.name ?? "Startup"}</Badge>
                              <span className="text-muted">{when(r.generated_at)}</span>
                              <span className="ml-auto flex gap-2">
                                <Button size="sm" variant="secondary" disabled={busy === r.id} onClick={() => void downloadReport(r).catch((e) => setMessage({ tone: "error", text: e.message }))}>
                                  <Download className="size-3.5" aria-hidden="true" /> Download
                                </Button>
                                {canManage ? (
                                  <Button size="sm" variant="ghost" aria-label={`Delete report ${r.code}`} disabled={!!busy} onClick={() => remove(r)}>
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                ) : null}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </Card>
                  )}
                </section>
              </>
            )}
          </LoadState>
        )}
      </PageBody>
    </AppShell>
  );
}
