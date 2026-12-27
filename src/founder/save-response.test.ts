import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: { message: string; code?: string } | null };

/** What the fake database answers, per operation. */
const db = vi.hoisted(() => ({
  deleted: { data: [], error: null } as Result,
  left: { data: null, error: null } as Result,
  upsert: { data: null, error: null } as Result,
  calls: [] as string[],
}));

vi.mock("@/lib/supabase", () => {
  /** A chainable query that resolves to the result chosen for its operation. */
  const query = (result: () => Result, name: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["eq", "select"]) q[m] = () => q;
    q.maybeSingle = () => {
      db.calls.push(`${name}.maybeSingle`);
      return Promise.resolve(result());
    };
    q.then = (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => {
      db.calls.push(name);
      return Promise.resolve(result()).then(ok, bad);
    };
    return q;
  };
  return {
    supabase: {
      from: () => ({
        delete: () => query(() => db.deleted, "delete"),
        select: () => query(() => db.left, "select"),
        upsert: () => query(() => db.upsert, "upsert"),
      }),
    },
  };
});

const { saveResponse } = await import("./api");
const { SaveRefusedError } = await import("./autosave");

const cleared = { question_id: "CUS-1", option_id: null, narrative: null, carry_status: null };
const answered = { ...cleared, option_id: "CUS-1-b" };

beforeEach(() => {
  db.deleted = { data: [], error: null };
  db.left = { data: null, error: null };
  db.upsert = { data: null, error: null };
  db.calls = [];
});

describe("saving one answer", () => {
  it("clears a saved answer", async () => {
    db.deleted = { data: [{ question_id: "CUS-1" }], error: null };
    await expect(saveResponse("cp", cleared)).resolves.toBeUndefined();
    expect(db.calls).toEqual(["delete"]);
  });

  it("treats clearing an answer that was never saved as done", async () => {
    await expect(saveResponse("cp", cleared)).resolves.toBeUndefined();
    expect(db.calls).toEqual(["delete", "select.maybeSingle"]);
  });

  it("reports a refused clear: nothing deleted but the answer is still there", async () => {
    db.left = { data: { question_id: "CUS-1" }, error: null };
    await expect(saveResponse("cp", cleared)).rejects.toBeInstanceOf(SaveRefusedError);
  });

  it("reports a refused write as refused, and other failures as plain errors", async () => {
    db.upsert = { data: null, error: { message: "new row violates row-level security policy", code: "42501" } };
    await expect(saveResponse("cp", answered)).rejects.toBeInstanceOf(SaveRefusedError);
    db.upsert = { data: null, error: { message: "Failed to fetch", code: "" } };
    const err = await saveResponse("cp", answered).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(SaveRefusedError);
  });
});
