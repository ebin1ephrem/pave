import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A mocked database: every write succeeds, so only the email step can fail.
const db = vi.hoisted(() => ({
  upsert: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/lib/supabase", () => ({
  SUPABASE_URL: "https://test-project.supabase.co",
  supabase: {
    from: () => ({ upsert: db.upsert }),
    rpc: db.rpc,
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { requestEvidence } from "@/manager/results";
import { EmailsNotSent, plainEmailReason, reopenCheckpoint, saveWindow } from "./api";

const serverSays = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.upsert.mockClear();
  db.rpc.mockClear();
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

  it("requestEvidence without reopen changed nothing, so a failure is a plain error", async () => {
    vi.stubGlobal("fetch", serverSays(500, { error: "Something went wrong. Try again." }));
    const err = await requestEvidence({ checkpointId: "c1", dimensionName: "Customer", note: "", reopen: false }).catch((e: unknown) => e);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(err).not.toBeInstanceOf(EmailsNotSent);
  });
});
