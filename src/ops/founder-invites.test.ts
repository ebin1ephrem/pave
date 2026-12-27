import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkEmail, isReservedAddress, RESERVED_DETAIL } from "../../supabase/functions/_shared/email-check";
import type { EmailResult, LinkResult } from "./api";
import { chunk, heldCount, invitesByFounder, outcomeOf, releaseAll, runImport, summariseOutcomes, type ImportDeps } from "./founder-invites";
import { checkRows, importPayload, readImportCsv } from "./startup-import";

const YEAR = 2026;
const sample = () => importPayload(checkRows(readImportCsv(readFileSync("docs/sample-startups-40.csv", "utf8")).rows, { startupNames: [], founderEmails: [] }, YEAR), YEAR);

/**
 * A stand-in server: creates ids, and answers link_founders the way the server plans each founder
 * (supabase/functions/_shared/founder-invites.ts, tested on its own): refused by the email check,
 * skipped if reserved, otherwise held or sent.
 */
type Plan =
  | { line: number; startup_id: string; refused: string }
  | { line: number; startup_id: string; email: string; initial: "held" | "queued" | "skipped"; detail: string | null };
function planFounders(founders: { line: number; startup_id: string; email: string }[], hold: boolean): Plan[] {
  return founders.map((f): Plan => {
    const c = checkEmail(f.email);
    if (!c.ok) return { line: f.line, startup_id: f.startup_id, refused: c.error };
    const initial = isReservedAddress(c.email) ? ("skipped" as const) : hold ? ("held" as const) : ("queued" as const);
    return { line: f.line, startup_id: f.startup_id, email: c.email, initial, detail: initial === "skipped" ? RESERVED_DETAIL : null };
  });
}

function fakeServer(opts: { failBatch?: number } = {}) {
  const calls = { importStartups: 0, linkFounders: [] as { hold: boolean; size: number }[], release: 0 };
  let batch = 0;
  const deps: ImportDeps = {
    importStartups: async (rows) => {
      calls.importStartups++;
      return rows.map((r) => ({ line: r.line, startupId: `00000000-0000-4000-8000-${String(r.line).padStart(12, "0")}` }));
    },
    linkFounders: async (hold, founders) => {
      calls.linkFounders.push({ hold, size: founders.length });
      if (batch++ === opts.failBatch) throw new Error("Too many requests. Try again later.");
      return planFounders(founders, hold).map((p): LinkResult =>
        "refused" in p
          ? { line: p.line, startup_id: p.startup_id, email: null, status: "failed", detail: p.refused }
          : { line: p.line, startup_id: p.startup_id, email: p.email, status: p.initial === "queued" ? "sent" : p.initial, detail: p.detail },
      );
    },
  };
  return { deps, calls };
}

describe("chunk", () => {
  it("splits into batches of the given size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 50)).toEqual([]);
  });
});

describe("runImport", () => {
  it("does nothing at all when no row is ready", async () => {
    const { deps, calls } = fakeServer();
    expect(await runImport([], true, deps)).toEqual([]);
    expect(calls).toEqual({ importStartups: 0, linkFounders: [], release: 0 });
  });
  it("imports the 40-row sample in one create call and one link call, with every invite held", async () => {
    const { deps, calls } = fakeServer();
    const out = await runImport(sample(), true, deps);
    expect(calls.importStartups).toBe(1);
    expect(calls.linkFounders).toEqual([{ hold: true, size: 37 }]);
    expect(out).toHaveLength(37);
    // Reserved addresses are skipped with the reserved detail, never failed; real ones are held.
    expect(out.filter((o) => o.status === "skipped").every((o) => o.detail === RESERVED_DETAIL && o.email.endsWith("@example.org"))).toBe(true);
    expect(summariseOutcomes(out)).toBe("3 held, 34 skipped.");
    expect(out.some((o) => o.status === "sent")).toBe(false);
  });
  it("sends at once when Hold invites is off", async () => {
    const { deps, calls } = fakeServer();
    const out = await runImport(sample(), false, deps);
    expect(calls.linkFounders[0]!.hold).toBe(false);
    expect(summariseOutcomes(out)).toBe("3 sent, 34 skipped.");
  });
  it("links in batches of 50 and keeps going when one batch fails", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ line: i + 2, name: `S${i}`, sector: null, website: null, founded_year: null, founder_email: `f${i}@example.org`, founder_name: "" }));
    const { deps, calls } = fakeServer({ failBatch: 1 });
    const out = await runImport(rows, true, deps);
    expect(calls.linkFounders.map((c) => c.size)).toEqual([50, 50, 20]);
    expect(out.slice(50, 100).every((o) => o.status === "failed" && /Startup created, founder not linked: Too many requests/.test(o.detail))).toBe(true);
    expect(out.slice(0, 50).every((o) => o.status === "skipped")).toBe(true);
    expect(out.slice(100).every((o) => o.status === "skipped")).toBe(true);
  });
  it("creates nothing and links nothing if the create call is refused", async () => {
    const { deps, calls } = fakeServer();
    deps.importStartups = async () => {
      throw new Error("You do not manage this program.");
    };
    await expect(runImport(sample(), true, deps)).rejects.toThrow(/do not manage/);
    expect(calls.linkFounders).toEqual([]);
  });
  it("shows the server's per-row error", async () => {
    const { deps } = fakeServer();
    const rows = [{ line: 2, name: "A", sector: null, website: null, founded_year: null, founder_email: "a@gmial.com", founder_name: "" }];
    expect((await runImport(rows, true, deps))[0]).toMatchObject({ status: "failed", detail: "Check the address: did you mean a@gmail.com?" });
  });
});

describe("outcomeOf", () => {
  const r = (status: LinkResult["status"], detail: string | null = null): LinkResult => ({ line: 2, startup_id: "s", email: "a@example.org", status, detail });
  it("maps each server status", () => {
    expect(outcomeOf(r("held"))).toMatchObject({ status: "held", detail: expect.stringMatching(/Send invites/) });
    expect(outcomeOf(r("sent", "Sent through the email provider (brevo)"))).toEqual({ status: "sent", detail: "Sent through the email provider (brevo)" });
    expect(outcomeOf(r("skipped", RESERVED_DETAIL))).toEqual({ status: "skipped", detail: RESERVED_DETAIL });
    expect(outcomeOf(r("queued"))).toMatchObject({ status: "skipped", detail: expect.stringMatching(/daily email job/) });
    expect(outcomeOf(r("failed", "x"))).toEqual({ status: "failed", detail: "x" });
    expect(outcomeOf(undefined)).toMatchObject({ status: "failed" });
  });
});

describe("releaseAll", () => {
  const sent = (n: number): EmailResult[] => Array.from({ length: n }, (_, i) => ({ to_email: `f${i}@x.org`, status: "sent", detail: null }));
  it("keeps releasing until nothing is held", async () => {
    const answers = [{ emails: sent(50), remaining: 30 }, { emails: sent(30), remaining: 0 }];
    let calls = 0;
    const progress: number[] = [];
    const out = await releaseAll(async () => answers[calls++]!, (n) => progress.push(n));
    expect(calls).toBe(2);
    expect(out).toMatchObject({ remaining: 0, error: null });
    expect(out.emails).toHaveLength(80);
    expect(progress).toEqual([50, 80]);
  });
  it("makes one call when nothing is held", async () => {
    let calls = 0;
    expect(await releaseAll(async () => (calls++, { emails: [], remaining: 0 }))).toEqual({ emails: [], remaining: 0, error: null });
    expect(calls).toBe(1);
  });
  it("stops if a call releases nothing even though some are still held", async () => {
    let calls = 0;
    const out = await releaseAll(async () => (calls++, { emails: [], remaining: 3 }));
    expect(calls).toBe(1);
    expect(out.remaining).toBe(3);
  });
  it("throws when the first call fails and keeps what was sent when a later one fails", async () => {
    await expect(releaseAll(async () => Promise.reject(new Error("Too many requests. Try again later.")))).rejects.toThrow(/Too many/);
    let calls = 0;
    const out = await releaseAll(async () => {
      if (calls++ === 0) return { emails: sent(50), remaining: 10 };
      throw new Error("Please try again shortly.");
    });
    expect(out).toMatchObject({ remaining: 10, error: "Please try again shortly." });
    expect(out.emails).toHaveLength(50);
  });
  it("never loops forever", async () => {
    let calls = 0;
    const out = await releaseAll(async () => (calls++, { emails: sent(1), remaining: 5 }));
    expect(calls).toBe(20);
    expect(out.error).toMatch(/safety limit/);
  });
});

describe("held invitations", () => {
  const inv = (startupId: string, userId: string, status: "held" | "sent" | null) => ({ startupId, userId, email: null, status, detail: null });
  it("counts held invitations and finds each founder's latest", () => {
    const list = [inv("s1", "u1", "held"), inv("s1", "u2", "sent"), inv("s2", "u3", null), inv("s3", "u4", "held")];
    expect(heldCount(list)).toBe(2);
    expect(invitesByFounder(list).get("s1:u2")?.status).toBe("sent");
    expect(invitesByFounder(list).get("s9:u9")).toBeUndefined();
  });
});
