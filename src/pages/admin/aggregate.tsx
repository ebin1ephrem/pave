import { Sigma } from "lucide-react";
import { DIMENSIONS } from "../../../framework/schema";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { SectionHeader } from "@/components/patterns/section-header";
import { StatStrip } from "@/components/patterns/stat-tile";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Card } from "@/components/ui/card";
import { CHECKPOINT_ORDER, type CheckpointType } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { useLoad } from "@/lib/use-load";
import { cn } from "@/lib/utils";
import { loadResults, type StartupResult } from "@/manager/results";

/** Groups smaller than this are hidden, so no single startup can be picked out. */
const MIN_GROUP = 5;

/**
 * Research use is agreed by each program (decided 22 Dec 2026), not by founders, so every startup
 * the page can load is included. Nothing is named: only counts, averages and stage distributions.
 */
export default function Aggregate() {
  const { label: cpLabel } = useCheckpoints();
  const { data, loading, error, reload } = useLoad("aggregate", () => loadResults({ all: true }, false));

  return (
    <AppShell>
      <PageHeader
        title="Aggregate"
        description="Final stages across every tenant, with no startup, founder or organisation named. It covers startups in programs that have agreed to anonymised research use."
      />
      <PageBody className="grid gap-6">
        <LoadState loading={loading} error={error} onRetry={reload}>
          <AggregateView startups={data?.startups ?? []} cpLabel={cpLabel} />
        </LoadState>
      </PageBody>
    </AppShell>
  );
}

/** The figures: every startup given, grouped by checkpoint, with groups under MIN_GROUP hidden. */
export function AggregateView({ startups: included, cpLabel }: { startups: StartupResult[]; cpLabel: (type: CheckpointType) => string }) {
  const tenants = new Set(included.map((s) => s.tenantId)).size;
  return (
    <>
      <StatStrip
        stats={[
          { label: "Startups included", value: included.length, hint: "Programs agreed to research use" },
          { label: "Tenants represented", value: tenants },
          { label: "Smallest group shown", value: MIN_GROUP, hint: "Smaller groups are hidden" },
        ]}
      />
      {included.length === 0 ? (
        <EmptyState icon={Sigma} title="Nothing to aggregate yet" body="There are no startups yet, so there is nothing to show." />
      ) : (
        <>
          {CHECKPOINT_ORDER.map((type) => {
            const scored = included.filter((s) => s.checkpoints[type]?.dims);
            return (
              <section key={type} className="grid gap-3">
                <SectionHeader eyebrow={`${scored.length} startups`} title={cpLabel(type)} />
                {scored.length < MIN_GROUP ? (
                  <Notice tone="info">Fewer than {MIN_GROUP} startups have submitted this checkpoint, so it is hidden.</Notice>
                ) : (
                  <Card className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-[13.5px]">
                      <caption className="sr-only">Distribution of final stages at {cpLabel(type)}</caption>
                      <thead>
                        <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                          <th scope="col" className="px-4 py-3 font-semibold">Dimension</th>
                          <th scope="col" className="px-3 py-3 font-semibold">Average</th>
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <th key={n} scope="col" className="px-2 py-3 text-center font-semibold">{n}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {DIMENSIONS.map((d) => {
                          const stages = scored.map((s) => s.checkpoints[type]!.dims![d.code].finalStage);
                          const avg = stages.reduce((a, b) => a + b, 0) / stages.length;
                          return (
                            <tr key={d.code} className="border-b border-line last:border-b-0">
                              <th scope="row" className="px-4 py-3 font-medium">{d.name}</th>
                              <td className="px-3 py-3 tabular-nums">{avg.toFixed(1)}</td>
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
                                const count = stages.filter((x) => x === n).length;
                                return (
                                  <td key={n} className={cn("px-2 py-3 text-center tabular-nums", count ? "" : "text-faint")}>
                                    {count || "·"}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                )}
              </section>
            );
          })}
          <ChangeTable startups={included} />
        </>
      )}
    </>
  );
}

function ChangeTable({ startups }: { startups: StartupResult[] }) {
  const both = startups.filter((s) => s.checkpoints.benchmark?.dims && s.checkpoints.endline?.dims);
  return (
    <section className="grid gap-3">
      <SectionHeader eyebrow={`${both.length} startups`} title="Benchmark to Endline" />
      {both.length < MIN_GROUP ? (
        <Notice tone="info">Fewer than {MIN_GROUP} startups have both a Benchmark and an Endline, so change is hidden.</Notice>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                <th scope="col" className="px-4 py-3 font-semibold">Dimension</th>
                <th scope="col" className="px-3 py-3 font-semibold">Average change</th>
                <th scope="col" className="px-3 py-3 font-semibold">Moved up at least one stage</th>
              </tr>
            </thead>
            <tbody>
              {DIMENSIONS.map((d) => {
                const deltas = both.map((s) => s.checkpoints.endline!.dims![d.code].finalStage - s.checkpoints.benchmark!.dims![d.code].finalStage);
                const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
                return (
                  <tr key={d.code} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-4 py-3 font-medium">{d.name}</th>
                    <td className="px-3 py-3 tabular-nums">{avg > 0 ? "+" : ""}{avg.toFixed(1)}</td>
                    <td className="px-3 py-3 tabular-nums">{Math.round((deltas.filter((x) => x >= 1).length / deltas.length) * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </section>
  );
}
