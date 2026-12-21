import { Download, Grid3x3 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DIMENSIONS } from "../../../framework/schema";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { FilterChips } from "@/components/patterns/filter-chips";
import { CheckpointOpenHint, NoProgram } from "@/components/patterns/no-program";
import { LoadState, Notice } from "@/components/patterns/notice";
import { SectionHeader } from "@/components/patterns/section-header";
import { bandOf, StageBadge, type Band } from "@/components/patterns/stage-badge";
import { StatStrip } from "@/components/patterns/stat-tile";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { reportsChange, type CheckpointType } from "@/founder/api";
import { downloadCsv } from "@/lib/csv";
import { useCheckpoints } from "@/lib/checkpoints";
import { recordedDownload } from "@/ops/api";
import { useLoad } from "@/lib/use-load";
import { cn } from "@/lib/utils";
import { cohortView, filterCohort, NoMatchesStatus } from "@/manager/cohort-filters";
import { bottleneckOf, latestSubmitted } from "@/manager/compute";
import { loadResults, type StartupResult } from "@/manager/results";
import { DIMENSION_NAME, defaultCheckpoint, useCanManage } from "@/manager/shared";
import { reportedDelta } from "@/scoring/engine";

const BANDS: Band[] = ["Explore", "Validate", "Scale"];
const STATUS_LABEL = { not_started: "Not started", in_progress: "In progress", submitted: "Submitted", reviewed: "Reviewed" } as const;

export default function Cohort() {
  const { label: cpLabel, options: cpOptions, setup } = useCheckpoints();
  const { user, programId } = useSession();
  const canManage = useCanManage();
  const key = user?.preview || !programId ? null : programId;
  const { data, loading, error, reload } = useLoad(key, () => loadResults({ programId: programId! }, canManage));
  const program = user?.programs.find((p) => p.id === programId);

  const [checkpoint, setCheckpoint] = useState<CheckpointType[] | null>(null);
  const [bands, setBands] = useState<Band[]>([]);
  const [sectors, setSectors] = useState<string[]>([]);

  const startups = data?.startups ?? [];
  const type: CheckpointType = checkpoint?.[0] ?? defaultCheckpoint(startups);
  const sectorOptions = useMemo(
    () => [...new Set(startups.map((s) => s.sector?.trim().toLowerCase()).filter((s): s is string => !!s))].sort(),
    [startups],
  );

  const rows = filterCohort(startups, type, bands, sectors);
  const view = cohortView(startups.length, rows.length);
  const filtersRef = useRef<HTMLDivElement>(null);
  const clearFilters = () => {
    setCheckpoint(null);
    setBands([]);
    setSectors([]);
    // The button goes away with the message; keep keyboard focus on the page, at the filters.
    filtersRef.current?.focus();
  };

  const submittedRows = rows.filter((s) => s.checkpoints[type]?.dims);
  const cells = submittedRows.flatMap((s) => DIMENSIONS.map((d) => s.checkpoints[type]!.dims![d.code].finalStage));
  const average = cells.length ? cells.reduce((a, b) => a + b, 0) / cells.length : null;
  const byBand = BANDS.map((b) => `${b} ${cells.filter((c) => bandOf(c) === b).length}`).join(" · ");
  const missingCells = new Set(
    rows.flatMap((s) => (s.checkpoints[type]?.gaps ?? []).filter((g) => g.issue === "missing").map((g) => `${s.enrollmentId}:${g.dimension}`)),
  ).size;

  const [exportError, setExportError] = useState<string | null>(null);
  const exportGrid = () => {
    setExportError(null);
    void recordedDownload("cohort_csv", programId!, () => downloadCsv(`pave-cohort-${type}.csv`, [
      ["Startup", "Sector", "Checkpoint", "Status", ...DIMENSIONS.flatMap((d) => [`${d.name} stage`, `${d.name} confidence`, `${d.name} adjusted`]), "Bottleneck"],
      ...rows.map((s) => {
        const r = s.checkpoints[type];
        const dims = r?.dims;
        return [
          s.name,
          s.sector,
          cpLabel(type),
          r ? STATUS_LABEL[r.checkpoint.status] : "",
          ...DIMENSIONS.flatMap((d) => (dims ? [dims[d.code].finalStage, dims[d.code].system.confidence, dims[d.code].override ? "yes" : "no"] : ["", "", ""])),
          dims ? DIMENSION_NAME[bottleneckOf(dims).dimension] : "",
        ];
      }),
    ])).catch((e: Error) => setExportError(e.message));
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow={program ? `${program.name}${program.tenant ? ` · ${program.tenant}` : ""}` : undefined}
        title="Cohort"
        description="Where each startup stands, by dimension. Stages shown are final: the system score, or the manager's override where there is one."
        actions={
          startups.length ? (
            <Button size="sm" variant="secondary" onClick={exportGrid}>
              <Download className="size-3.5" aria-hidden="true" /> Export CSV
            </Button>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        {exportError ? <Notice tone="error">{exportError}</Notice> : null}
        {!key ? (
          <NoProgram icon={Grid3x3} />
        ) : (
          <LoadState loading={loading} error={error} onRetry={reload}>
            {view === "no-startups" ? (
              <EmptyState
                icon={Grid3x3}
                title="No startups in this program"
                body={canManage ? "Add startups and invite their founders. The grid fills in as they submit." : "The program's managers add startups. The grid fills in as founders submit."}
                action={canManage ? <Button asChild size="sm"><Link to="/manager/startups">Add startups</Link></Button> : undefined}
              />
            ) : (
              <>
                <div ref={filtersRef} tabIndex={-1} role="group" aria-label="Filters" className="grid gap-3">
                  <Filter label="Checkpoint">
                    <FilterChips label="Checkpoint" options={cpOptions} selected={[type]} onChange={(v) => v.length && setCheckpoint(v)} />
                  </Filter>
                  <Filter label="Band">
                    <FilterChips label="Band" multiple options={BANDS.map((b) => ({ value: b, label: b }))} selected={bands} onChange={setBands} />
                  </Filter>
                  {sectorOptions.length ? (
                    <Filter label="Sector">
                      <FilterChips label="Sector" multiple options={sectorOptions.map((s) => ({ value: s, label: s }))} selected={sectors} onChange={setSectors} />
                    </Filter>
                  ) : null}
                </div>

                <StatStrip
                  stats={[
                    { label: "Startups", value: rows.length, hint: rows.length !== startups.length ? `of ${startups.length} in the program` : "In this program" },
                    { label: "Submitted", value: `${submittedRows.length} / ${rows.length}`, hint: cpLabel(type) },
                    { label: "Average stage", value: average === null ? "—" : average.toFixed(1), hint: average === null ? "Nothing submitted yet" : byBand },
                    {
                      label: "Missing evidence",
                      value: missingCells,
                      hint: "Startup dimensions with an unproven claim",
                      href: "/manager/evidence-gaps",
                      emphasis: missingCells > 0,
                    },
                  ]}
                />
                {canManage && submittedRows.length === 0 ? <CheckpointOpenHint /> : null}

                <NoMatchesStatus show={view === "no-matches"} onClear={clearFilters} />

                {view === "grid" ? (
                  <>
                    <Card className="overflow-x-auto">
                      <table className="w-full min-w-[860px] border-collapse text-left text-[13.5px]">
                        <caption className="sr-only">Final stage per startup and dimension at {cpLabel(type)}</caption>
                        <thead>
                          <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                            <th scope="col" className="sticky left-0 bg-canvas px-4 py-3 font-semibold">Startup</th>
                            {DIMENSIONS.map((d) => <th key={d.code} scope="col" className="px-2 py-3 font-semibold">{d.name}</th>)}
                            <th scope="col" className="px-4 py-3 font-semibold">Bottleneck</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((s) => <GridRow key={s.enrollmentId} startup={s} type={type} />)}
                        </tbody>
                      </table>
                    </Card>
                    <p className="-mt-3 text-[12.5px] text-muted">
                      The dot shows confidence: green high, amber medium, red low. “adj.” marks a manager override. Select a stage to see its
                      rationale and evidence.
                    </p>

                    {/* An Evaluation-only program has no Endline, so there is no change to report. */}
                    {reportsChange(setup) ? <DeltaTable startups={rows} programId={programId!} /> : null}
                  </>
                ) : null}
              </>
            )}
          </LoadState>
        )}
      </PageBody>
    </AppShell>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="eyebrow w-[84px] shrink-0">{label}</span>
      {children}
    </div>
  );
}

function GridRow({ startup, type }: { startup: StartupResult; type: CheckpointType }) {
  const r = startup.checkpoints[type];
  const dims = r?.dims;
  const detail = `/manager/startups/${startup.enrollmentId}?checkpoint=${type}`;
  return (
    <tr className="border-b border-line last:border-b-0">
      <th scope="row" className="sticky left-0 bg-canvas px-4 py-3 font-medium">
        <Link to={detail} className="underline-offset-2 hover:underline">{startup.name}</Link>
        {!dims ? <span className="mt-0.5 block text-[12px] font-normal text-muted">{r ? STATUS_LABEL[r.checkpoint.status] : "Not enrolled"}</span> : null}
      </th>
      {DIMENSIONS.map((d) => {
        const cell = dims?.[d.code];
        return (
          <td key={d.code} className="px-2 py-2.5">
            {cell ? (
              <Link
                to={`${detail}#${d.code}`}
                aria-label={`${startup.name}, ${d.name}: Stage ${cell.finalStage}, ${cell.system.confidence.toLowerCase()} confidence${cell.override ? ", adjusted by manager" : ""}`}
                className="inline-flex items-center gap-1 rounded-full focus-visible:outline-2"
              >
                <StageBadge stage={cell.finalStage} confidence={cell.system.confidence} className="cursor-pointer hover:opacity-80" />
                {cell.override ? <span className="text-[11px] text-muted">adj.</span> : null}
              </Link>
            ) : (
              <span className="text-faint">—</span>
            )}
          </td>
        );
      })}
      <td className="px-4 py-2.5 text-[13px]">{dims ? DIMENSION_NAME[bottleneckOf(dims).dimension] : <span className="text-faint">—</span>}</td>
    </tr>
  );
}

function DeltaTable({ startups, programId }: { startups: StartupResult[]; programId: string }) {
  const { label: cpLabel } = useCheckpoints();
  const [exportError, setExportError] = useState<string | null>(null);
  const rows = startups.map((s) => {
    const finals = (t: CheckpointType) => {
      const dims = s.checkpoints[t]?.dims;
      return dims ? Object.fromEntries(DIMENSIONS.map((d) => [d.code, dims[d.code].finalStage])) : undefined;
    };
    const delta = reportedDelta({ benchmark: finals("benchmark"), endline: finals("endline") });
    const latest = latestSubmitted(s.checkpoints);
    return { s, delta, has: DIMENSIONS.some((d) => delta[d.code] !== null), bottleneck: latest?.dims ? bottleneckOf(latest.dims) : null, latest };
  });
  const complete = rows.filter((r) => r.has);

  const exportDelta = () => {
    setExportError(null);
    void recordedDownload("delta_csv", programId, () => downloadCsv("pave-cohort-delta.csv", [
      ["Startup", ...DIMENSIONS.map((d) => `${d.name} change`), "Average change", "Bottleneck", "Bottleneck stage", "As of"],
      ...rows.map(({ s, delta, has, bottleneck, latest }) => [
        s.name,
        ...DIMENSIONS.map((d) => delta[d.code]),
        has ? (DIMENSIONS.reduce((t, d) => t + (delta[d.code] ?? 0), 0) / DIMENSIONS.length).toFixed(2) : "",
        bottleneck ? DIMENSION_NAME[bottleneck.dimension] : "",
        bottleneck?.finalStage ?? "",
        latest ? cpLabel(latest.checkpoint.type) : "",
      ]),
    ])).catch((e: Error) => setExportError(e.message));
  };

  return (
    <section aria-labelledby="delta-heading" className="mt-4 grid gap-4">
      {exportError ? <Notice tone="error">{exportError}</Notice> : null}
      <SectionHeader
        eyebrow="Progress"
        title="Benchmark to Endline"
        actions={<Button size="sm" variant="secondary" onClick={exportDelta}><Download className="size-3.5" aria-hidden="true" /> Export CSV</Button>}
      />
      <p className="-mt-2 max-w-[70ch] text-[13.5px] text-muted">
        Reported change is always Benchmark to Endline; Midline is not counted. The bottleneck is the lowest dimension at the latest
        submitted checkpoint.
        {complete.length === 0 ? " No startup has submitted both yet, so changes are blank." : ""}
      </p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-[13.5px]">
          <caption id="delta-heading" className="sr-only">Change in final stage from Benchmark to Endline, and bottleneck dimension</caption>
          <thead>
            <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
              <th scope="col" className="px-4 py-3 font-semibold">Startup</th>
              {DIMENSIONS.map((d) => <th key={d.code} scope="col" className="px-2 py-3 font-semibold">{d.name}</th>)}
              <th scope="col" className="px-4 py-3 font-semibold">Bottleneck</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, delta, bottleneck, latest }) => (
              <tr key={s.enrollmentId} className="border-b border-line last:border-b-0">
                <th scope="row" className="px-4 py-3 font-medium">{s.name}</th>
                {DIMENSIONS.map((d) => {
                  const v = delta[d.code];
                  return (
                    <td key={d.code} className={cn("px-2 py-3 tabular-nums", v === null ? "text-faint" : v > 0 ? "text-ok" : v < 0 ? "text-danger" : "text-muted")}>
                      {v === null ? "—" : v > 0 ? `+${v}` : v}
                    </td>
                  );
                })}
                <td className="px-4 py-3">
                  {bottleneck ? (
                    <span className="flex flex-wrap items-center gap-1.5">
                      {DIMENSION_NAME[bottleneck.dimension]} <StageBadge stage={bottleneck.finalStage} />
                      <Badge tone="faint">{cpLabel(latest!.checkpoint.type)}</Badge>
                    </span>
                  ) : (
                    <span className="text-faint">Not submitted</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}
