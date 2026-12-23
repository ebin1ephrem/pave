import { FileText, Loader2, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/patterns/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type CheckpointType } from "@/founder/api";
import type { StartupResult } from "@/manager/results";
import { generateStartupReport } from "@/reports/api";
import { formatDuration, mergeRows, planBulk, retryable, runBulk, summarise, type BulkItem, type BulkRow, type RunControl } from "@/reports/bulk";

type Item = BulkItem & { startup: StartupResult };

const STATUS: Record<BulkRow["status"], { label: string; tone: "ok" | "faint" | "danger" | "warn" }> = {
  done: { label: "Generated", tone: "ok" },
  skipped: { label: "Skipped", tone: "faint" },
  failed: { label: "Failed", tone: "danger" },
  not_run: { label: "Not run", tone: "warn" },
};

/**
 * "Generate all reports" for one program and checkpoint. It covers every startup that matches the
 * search and filters, on every page of the table, not only the page on screen. Startups are drawn
 * one at a time, in the order of the table, and each PDF is stored before the next starts.
 */
export function BulkRun({
  startups,
  type,
  label,
  existing,
  filtered,
  disabled,
  onRunning,
  onStored,
  onCohort,
}: {
  startups: StartupResult[];
  type: CheckpointType;
  /** What the program calls this checkpoint, e.g. "Evaluation" (checkpointLabel). */
  label: string;
  /** Enrollments that already have a report for this checkpoint. */
  existing: ReadonlySet<string>;
  /** True when a search or filter narrows the list, so the copy can say so. */
  filtered: boolean;
  disabled: boolean;
  onRunning: (running: boolean) => void;
  onStored: () => void;
  onCohort: () => void;
}) {
  const [regenerate, setRegenerate] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; current: string | null } | null>(null);
  const [rows, setRows] = useState<BulkRow[] | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const control = useRef<RunControl>({ cancelled: false });

  // A different checkpoint starts afresh. Changing the search or filters keeps the last results on
  // screen: they describe the startups that run covered.
  useEffect(() => {
    setRows(null);
    setElapsed(null);
  }, [type]);
  /** The startups the last run covered, so Retry failed works whatever the filters are now. */
  const lastItems = useRef<Item[]>([]);

  // Closing or reloading the tab stops the run; ask first.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const startupCount = `${startups.length} ${startups.length === 1 ? "startup" : "startups"}`;
  const items: Item[] = startups.map((s) => ({ enrollmentId: s.enrollmentId, name: s.name, submitted: !!s.checkpoints[type]?.dims, startup: s }));

  const execute = async (queue: Item[]): Promise<BulkRow[]> => {
    control.current = { cancelled: false };
    setCancelling(false);
    setRunning(true);
    onRunning(true);
    const start = performance.now();
    try {
      return await runBulk(queue, (i) => generateStartupReport(i.startup, type), {
        control: control.current,
        onProgress: (done, total, current) => setProgress({ done, total, current }),
      });
    } finally {
      setElapsed(performance.now() - start);
      setRunning(false);
      setProgress(null);
      onRunning(false);
      onStored();
    }
  };

  const generateAll = async () => {
    const plan = planBulk(items, existing, regenerate, label);
    lastItems.current = items;
    setRows(null);
    const ran = await execute(plan.queue);
    // Back into table order, so the list reads like the table above.
    const byId = new Map([...plan.skipped, ...ran].map((r) => [r.enrollmentId, r]));
    setRows(items.map((i) => byId.get(i.enrollmentId)!).filter(Boolean));
  };

  const retry = async () => {
    if (!rows) return;
    const ids = new Set(retryable(rows));
    const again = await execute(lastItems.current.filter((i) => ids.has(i.enrollmentId) && i.submitted));
    setRows(mergeRows(rows, again));
  };

  const summary = rows ? summarise(rows) : null;
  const toRetry = rows ? retryable(rows).length : 0;
  const problems = rows?.filter((r) => r.status !== "done") ?? [];

  return (
    <Card className="grid gap-4 p-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[1_1_240px]">
          <h3 className="text-[17px] font-medium tracking-[-0.02em]">Generate all reports</h3>
          <p className="mt-1 text-[13.5px] text-muted">
            One {label} profile for each of the {startupCount}{filtered ? " that match the search and filters" : " in this program"}, on every page of the list, not only the one on screen. Drawn one at a time in your browser and stored with a report ID. Startups that have not submitted the {label} are skipped.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" className="size-4 accent-ink" checked={regenerate} disabled={running} onChange={(e) => setRegenerate(e.target.checked)} />
            Regenerate existing reports
          </label>
          {running ? (
            <Button size="sm" variant="secondary" disabled={cancelling} onClick={() => {
              control.current.cancelled = true;
              setCancelling(true);
            }}>
              <Square className="size-3.5" aria-hidden="true" /> Cancel
            </Button>
          ) : (
            <Button size="sm" disabled={disabled} onClick={() => void generateAll()}>
              <FileText className="size-3.5" aria-hidden="true" /> Generate all reports ({startupCount})
            </Button>
          )}
        </div>
      </div>

      {running && progress ? (
        <div className="grid gap-2" aria-live="polite">
          <Notice tone="warn">Keep this tab open until the run finishes. Closing or reloading it stops the run; reports already stored are kept.</Notice>
          <div className="flex items-center gap-2 text-[13.5px]">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            <span className="font-medium tabular-nums">{progress.done} of {progress.total}</span>
            {progress.current ? <span className="truncate text-muted">Now drawing {progress.current}</span> : null}
            {cancelling ? <span className="text-muted">Stopping after this startup…</span> : null}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <div className="h-full bg-ink transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
          </div>
        </div>
      ) : null}

      {!running && summary ? (
        <div className="grid gap-3">
          <Notice tone={summary.failed ? "error" : summary.done ? "ok" : "info"}>
            {summary.text}
            {elapsed !== null && summary.done ? ` Took ${formatDuration(elapsed)}.` : ""}
            {summary.done ? " The new reports are in the list below." : ""}
          </Notice>
          <div className="flex flex-wrap gap-2">
            {toRetry ? (
              <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void retry()}>
                <RotateCcw className="size-3.5" aria-hidden="true" /> Retry failed ({toRetry})
              </Button>
            ) : null}
            {summary.done ? (
              <Button size="sm" variant="secondary" disabled={disabled} onClick={onCohort}>
                <FileText className="size-3.5" aria-hidden="true" /> Generate the cohort summary
              </Button>
            ) : null}
          </div>
          {problems.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line text-[13.5px]">
              {problems.map((r) => (
                <li key={r.enrollmentId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5">
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                  <span className="max-w-[40ch] truncate font-medium" title={r.name}>{r.name}</span>
                  <span className="basis-full text-muted sm:basis-auto">{r.reason}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
