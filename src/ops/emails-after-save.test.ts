import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A mocked database: every write succeeds, so only the email step can fail. Checkpoint c1 is a
// Benchmark in program p1; `windowOpen` is that window's state (null: no window row at all).
const db = vi.hoisted(() => ({
  upsert: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ error: null })),
  windowOpen: true as boolean | null,
  read: [] as string[],
}));
vi.mock("@/lib/supabase", () => ({
  SUPABASE_URL: "https://test-project.supabase.co",
  supabase: {
    from: (table: string) => {
      const answer =
        table === "checkpoints"
          ? { data: { type: "benchmark", enrollments: { program_id: "p1" } }, error: null }
          : table === "checkpoint_windows"
            ? { data: db.windowOpen === null ? null : { is_open: db.windowOpen }, error: null }
            : { data: null, error: null };
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => {
          db.read.push(table);
          return answer;
        },
        upsert: db.upsert,
      };
      return chain;
    },
    rpc: db.rpc,
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { requestEvidence } from "@/manager/results";
import { EmailsNotSent, plainEmailReason, reopenCheckpoint, saveWindow, WINDOW_CLOSED, WindowClosed } from "./api";

const serverSays = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.upsert.mockClear();
  db.rpc.mockClear();
  db.windowOpen = true;
  db.read = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("plainEmailReason", () => {
  it("passes on the server's own sentence", () => {
    expect(plainEmailReason(new Error("That checkpoint is not open."))).toBe("That checkpoint is not open.");
  });
  it("words a request that never reached the server", () => {
    expect(plainEmailReason(new TypeError("Failed to fetch"))).toBe("the email service could not be reached. Check your connection and try again.");
    expect(plainEmailReason("odd")).toMatch(/could not be reached/);
  });
});

describe("saveWindow", () => {
  it("opens the window and says so when the emails fail", async () => {
    vi.stubGlobal("fetch", serverSays(500, { error: "Something went wrong. Try again." }));
    const err = await saveWindow("p1", "benchmark", { is_open: true, due_date: null }, false).catch((e: unknown) => e);
    expect(db.upsert).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(EmailsNotSent);
    expect((err as Error).message).toBe("Opened, but the emails could not be sent: Something went wrong. Try again.");
  });

  it("says the email service could not be reached when the network is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const err = await saveWindow("p1", "benchmark", { is_open: true, due_date: null }, false).catch((e: unknown) => e);
    expect((err as Error).message).toBe("Opened, but the emails could not be sent: the email service could not be reached. Check your connection and try again.");
  });

  it("returns the email results when everything works", async () => {
    vi.stubGlobal("fetch", serverSays(200, { emails: [{ to_email: "a@example.org", status: "sent", detail: null }] }));
    await expect(saveWindow("p1", "benchmark", { is_open: true, due_date: null }, false)).resolves.toHaveLength(1);
  });

  it("is a plain error, not EmailsNotSent, when the window itself was not saved", async () => {
    db.upsert.mockResolvedValueOnce({ error: { message: "permission denied" } } as never);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const err = await saveWindow("p1", "benchmark", { is_open: true, due_date: null }, false).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(EmailsNotSent);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("reopen, then email", () => {
  it("reopenCheckpoint reports Reopened when only the emails fail", async () => {
    vi.stubGlobal("fetch", serverSays(403, { error: "You do not manage this startup." }));
    const err = await reopenCheckpoint("c1", "").catch((e: unknown) => e);
    expect(db.rpc).toHaveBeenCalledWith("reopen_checkpoint", { _checkpoint: "c1" });
    expect(err).toBeInstanceOf(EmailsNotSent);
    expect((err as Error).message).toBe("Reopened, but the emails could not be sent: You do not manage this startup.");
  });

  it("requestEvidence with reopen reports Reopened when only the emails fail", async () => {
    vi.stubGlobal("fetch", serverSays(500, { error: "Something went wrong. Try again." }));
    const err = await requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmailsNotSent);
    expect((err as Error).message).toMatch(/^Reopened, but the emails could not be sent/);
  });

  it("requestEvidence without reopen does not look at the window", async () => {
    db.windowOpen = false;
    vi.stubGlobal("fetch", serverSays(200, { emails: [] }));
    await expect(requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: false })).resolves.toEqual([]);
    expect(db.read).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("requestEvidence without reopen changed nothing, so a failure is a plain error", async () => {
    vi.stubGlobal("fetch", serverSays(500, { error: "Something went wrong. Try again." }));
    const err = await requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: false }).catch((e: unknown) => e);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(err).not.toBeInstanceOf(EmailsNotSent);
  });
});

describe("reopening needs the checkpoint's window to be open", () => {
  const closedCases: [string, boolean | null][] = [
    ["closed", false],
    ["never opened (no window row)", null],
  ];
  for (const [what, state] of closedCases) {
    it(`reopenCheckpoint stops before changing or sending anything when the window is ${what}`, async () => {
      db.windowOpen = state;
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      const err = await reopenCheckpoint("c1", "Please update the Customer answers").catch((e: unknown) => e);
      expect(err).toBeInstanceOf(WindowClosed);
      expect(err).not.toBeInstanceOf(EmailsNotSent);
      expect((err as Error).message).toBe(WINDOW_CLOSED);
      expect(db.read).toEqual(["checkpoints", "checkpoint_windows"]);
      expect(db.rpc).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });

    it(`requestEvidence with reopen stops before changing or sending anything when the window is ${what}`, async () => {
      db.windowOpen = state;
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      const err = await requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: true }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(WindowClosed);
      expect((err as Error).message).toBe("This checkpoint's window is closed. Open the window on the Checkpoints page first, then reopen.");
      expect(db.rpc).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  }

  it("reopenCheckpoint reopens and emails when the window is open", async () => {
    db.windowOpen = true;
    vi.stubGlobal("fetch", serverSays(200, { emails: [{ to_email: "a@example.org", status: "sent", detail: null }] }));
    await expect(reopenCheckpoint("c1", "")).resolves.toHaveLength(1);
    expect(db.rpc).toHaveBeenCalledWith("reopen_checkpoint", { _checkpoint: "c1" });
  });

  it("requestEvidence with reopen reopens and emails when the window is open", async () => {
    db.windowOpen = true;
    vi.stubGlobal("fetch", serverSays(200, { emails: [] }));
    await expect(requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: true })).resolves.toEqual([]);
    expect(db.rpc).toHaveBeenCalledWith("reopen_checkpoint", { _checkpoint: "c1" });
  });
});
