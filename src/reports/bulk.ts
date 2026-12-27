// "Generate all reports": the run logic, kept free of React and of the database so it can be tested.
// One startup at a time, never in parallel, so memory stays flat: each PDF is drawn, stored and
// released before the next one starts.

export interface BulkItem {
  enrollmentId: string;
  name: string;
  /** Whether the chosen checkpoint is submitted (and so has scores to report on). */
  submitted: boolean;
}

export type BulkStatus = "done" | "skipped" | "failed" | "not_run";

export interface BulkRow {
  enrollmentId: string;
  name: string;
  status: BulkStatus;
  /** Why it was skipped, why it failed, or why it did not run. */
  reason?: string;
  code?: string;
  reportId?: string;
  ms?: number;
}

export interface Plan<T extends BulkItem> {
  queue: T[];
  skipped: BulkRow[];
}

/**
 * Splits the startups into those to generate, in the order given, and those to skip with a reason:
 * not submitted, or already holding a report for this checkpoint (unless regenerate is chosen).
 */
export function planBulk<T extends BulkItem>(items: T[], existing: ReadonlySet<string>, regenerate: boolean, checkpointLabel: string): Plan<T> {
  const queue: T[] = [];
  const skipped: BulkRow[] = [];
  for (const item of items) {
    const base = { enrollmentId: item.enrollmentId, name: item.name };
    if (!item.submitted) skipped.push({ ...base, status: "skipped", reason: `The ${checkpointLabel} has not been submitted, so there is nothing to report on.` });
    else if (existing.has(item.enrollmentId) && !regenerate)
      skipped.push({ ...base, status: "skipped", reason: `Already has a ${checkpointLabel} report. Choose Regenerate to make a new one.` });
    else queue.push(item);
  }
  return { queue, skipped };
}

/** Set cancelled to true to stop after the startup that is being drawn now. */
export interface RunControl {
  cancelled: boolean;
}

export interface RunOptions {
  control: RunControl;
  /** Called before each startup (with done so far) and after the last one. */
  onProgress?: (done: number, total: number, current: string | null) => void;
  now?: () => number;
}

const reasonOf = (e: unknown): string => {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return m.trim() || "The report could not be generated (no reason was given).";
};

/**
 * Generates the queue one startup at a time. A failure is recorded against that startup and the run
 * moves on. After Cancel, the startup in progress finishes and the rest are marked as not run.
 */
export async function runBulk<T extends BulkItem>(
  queue: T[],
  generate: (item: T) => Promise<{ id: string; code: string }>,
  opts: RunOptions,
): Promise<BulkRow[]> {
  const now = opts.now ?? (() => Date.now());
  const rows: BulkRow[] = [];
  for (const [i, item] of queue.entries()) {
    const base = { enrollmentId: item.enrollmentId, name: item.name };
    if (opts.control.cancelled) {
      rows.push({ ...base, status: "not_run", reason: "Cancelled before it started." });
      continue;
    }
    opts.onProgress?.(i, queue.length, item.name);
    const start = now();
    try {
      const r = await generate(item);
      rows.push({ ...base, status: "done", code: r.code, reportId: r.id, ms: now() - start });
    } catch (e) {
      rows.push({ ...base, status: "failed", reason: reasonOf(e), ms: now() - start });
    }
  }
  opts.onProgress?.(rows.filter((r) => r.status !== "not_run").length, queue.length, null);
  return rows;
}

/** The startups to try again: those that failed or did not run. */
export function retryable(rows: BulkRow[]): string[] {
  return rows.filter((r) => r.status === "failed" || r.status === "not_run").map((r) => r.enrollmentId);
}

/** Replaces the rows of startups that were run again, keeping the original order. */
export function mergeRows(previous: BulkRow[], again: BulkRow[]): BulkRow[] {
  const latest = new Map(again.map((r) => [r.enrollmentId, r]));
  return previous.map((r) => latest.get(r.enrollmentId) ?? r);
}

export interface Summary {
  done: number;
  skipped: number;
  failed: number;
  notRun: number;
  text: string;
}

export function summarise(rows: BulkRow[]): Summary {
  const count = (s: BulkStatus) => rows.filter((r) => r.status === s).length;
  const done = count("done"), skipped = count("skipped"), failed = count("failed"), notRun = count("not_run");
  const parts = [`${done} generated`];
  if (skipped) parts.push(`${skipped} skipped`);
  if (failed) parts.push(`${failed} failed`);
  if (notRun) parts.push(`${notRun} not run (cancelled)`);
  return { done, skipped, failed, notRun, text: `${parts.join(", ")}.` };
}

/** "48 s", "2 min 05 s". */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/** Throws unless the blob is a non-trivial PDF, so a blank or broken file is never stored. */
export async function assertPdf(blob: Blob): Promise<void> {
  if (blob.size < 1000) throw new Error("The PDF came out empty, so it was not stored.");
  const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
  if (head !== "%PDF-") throw new Error("The file produced is not a PDF, so it was not stored.");
}
