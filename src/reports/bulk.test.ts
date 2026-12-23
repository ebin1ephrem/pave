import { describe, expect, it } from "vitest";
import { assertPdf, formatDuration, mergeRows, planBulk, retryable, runBulk, summarise, type BulkItem, type RunControl } from "./bulk";

const item = (n: number, submitted = true): BulkItem => ({ enrollmentId: `e${n}`, name: `Startup ${n}`, submitted });
const items = (count: number) => Array.from({ length: count }, (_, i) => item(i + 1));

describe("planBulk", () => {
  it("keeps the given order and skips unsubmitted startups with a reason", () => {
    const { queue, skipped } = planBulk([item(1), item(2, false), item(3)], new Set(), false, "Benchmark");
    expect(queue.map((q) => q.enrollmentId)).toEqual(["e1", "e3"]);
    expect(skipped).toEqual([{ enrollmentId: "e2", name: "Startup 2", status: "skipped", reason: "The Benchmark has not been submitted, so there is nothing to report on." }]);
  });
  it("skips startups that already have a report unless Regenerate is chosen", () => {
    const existing = new Set(["e1"]);
    expect(planBulk([item(1), item(2)], existing, false, "Benchmark").skipped[0]!.reason).toMatch(/Already has a Benchmark report/);
    expect(planBulk([item(1), item(2)], existing, true, "Benchmark").queue).toHaveLength(2);
  });
  it("never queues an unsubmitted startup, even with Regenerate", () => {
    expect(planBulk([item(1, false)], new Set(["e1"]), true, "Benchmark").queue).toEqual([]);
  });
});

describe("runBulk", () => {
  it("runs one at a time, in order, never two at once", async () => {
    const started: string[] = [];
    let running = 0, maxRunning = 0;
    const rows = await runBulk(items(5), async (i) => {
      started.push(i.enrollmentId);
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 1));
      running--;
      return { id: `r-${i.enrollmentId}`, code: `C${i.enrollmentId}` };
    }, { control: { cancelled: false } });
    expect(started).toEqual(["e1", "e2", "e3", "e4", "e5"]);
    expect(maxRunning).toBe(1);
    expect(rows.every((r) => r.status === "done")).toBe(true);
  });

  it("isolates failures: one startup failing does not stop the run", async () => {
    const rows = await runBulk(items(4), async (i) => {
      if (i.enrollmentId === "e2") throw new Error("Storage refused the upload.");
      if (i.enrollmentId === "e3") throw "plain string";
      return { id: "r", code: "C" };
    }, { control: { cancelled: false } });
    expect(rows.map((r) => r.status)).toEqual(["done", "failed", "failed", "done"]);
    expect(rows[1]!.reason).toBe("Storage refused the upload.");
    expect(rows[2]!.reason).toBe("plain string");
  });

  it("gives a reason even when the error has no message", async () => {
    const rows = await runBulk([item(1)], async () => { throw new Error(""); }, { control: { cancelled: false } });
    expect(rows[0]!.reason).toMatch(/no reason was given/);
  });

  it("reports progress as 'n of total'", async () => {
    const seen: string[] = [];
    await runBulk(items(3), async () => ({ id: "r", code: "C" }), {
      control: { cancelled: false },
      onProgress: (done, total, current) => seen.push(`${done} of ${total}${current ? ` (${current})` : ""}`),
    });
    expect(seen).toEqual(["0 of 3 (Startup 1)", "1 of 3 (Startup 2)", "2 of 3 (Startup 3)", "3 of 3"]);
  });

  it("stops after the current startup when cancelled and marks the rest as not run", async () => {
    const control: RunControl = { cancelled: false };
    const generated: string[] = [];
    const rows = await runBulk(items(5), async (i) => {
      generated.push(i.enrollmentId);
      if (i.enrollmentId === "e2") control.cancelled = true; // Cancel pressed while e2 is drawing
      return { id: "r", code: "C" };
    }, { control });
    expect(generated).toEqual(["e1", "e2"]);
    expect(rows.map((r) => r.status)).toEqual(["done", "done", "not_run", "not_run", "not_run"]);
    expect(summarise(rows).text).toBe("2 generated, 3 not run (cancelled).");
  });

  it("times each startup", async () => {
    let t = 0;
    const rows = await runBulk([item(1)], async () => { t += 1500; return { id: "r", code: "C" }; }, { control: { cancelled: false }, now: () => t });
    expect(rows[0]!.ms).toBe(1500);
  });
});

describe("retry", () => {
  it("retries only failed and not-run startups and merges the results in place", async () => {
    let attempt = 0;
    const first = await runBulk(items(3), async (i) => {
      if (i.enrollmentId === "e2" && attempt++ === 0) throw new Error("Network error");
      return { id: `r-${i.enrollmentId}`, code: "C" };
    }, { control: { cancelled: false } });
    expect(retryable(first)).toEqual(["e2"]);
    const again = await runBulk(items(3).filter((i) => retryable(first).includes(i.enrollmentId)), async (i) => ({ id: `r-${i.enrollmentId}`, code: "C2" }), {
      control: { cancelled: false },
    });
    const merged = mergeRows(first, again);
    expect(merged.map((r) => [r.enrollmentId, r.status])).toEqual([["e1", "done"], ["e2", "done"], ["e3", "done"]]);
    expect(retryable(merged)).toEqual([]);
  });
});

describe("summarise and formatDuration", () => {
  it("counts each outcome", () => {
    const s = summarise([
      { enrollmentId: "a", name: "A", status: "done" },
      { enrollmentId: "b", name: "B", status: "skipped" },
      { enrollmentId: "c", name: "C", status: "failed" },
    ]);
    expect(s).toMatchObject({ done: 1, skipped: 1, failed: 1, notRun: 0, text: "1 generated, 1 skipped, 1 failed." });
  });
  it("reads durations plainly", () => {
    expect(formatDuration(48_400)).toBe("48 s");
    expect(formatDuration(125_000)).toBe("2 min 05 s");
  });
});

describe("assertPdf", () => {
  it("refuses an empty or non-PDF file", async () => {
    await expect(assertPdf(new Blob([]))).rejects.toThrow(/empty/);
    await expect(assertPdf(new Blob(["x".repeat(2000)]))).rejects.toThrow(/not a PDF/);
    await expect(assertPdf(new Blob(["%PDF-1.3\n" + "x".repeat(2000)]))).resolves.toBeUndefined();
  });
});
