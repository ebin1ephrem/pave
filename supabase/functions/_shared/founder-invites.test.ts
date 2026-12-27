import { describe, expect, it } from "vitest";
import { RESERVED_DETAIL } from "./email-check";
import { HELD_DETAIL, MAX_FOUNDERS_PER_CALL, planFounders, readFounderBatch, type FounderInput } from "./founder-invites";

const S = "0b6c3f9e-8d1a-4c2b-9e7f-1a2b3c4d5e6f";
const f = (over: Partial<FounderInput> = {}): FounderInput => ({ line: 2, startup_id: S, email: "a+founderA@merstra.com", full_name: "A", ...over });

describe("readFounderBatch", () => {
  it("reads and trims each founder, numbering lines when none is given", () => {
    expect(readFounderBatch([{ startup_id: ` ${S} `, email: " X@Y.org ", full_name: 7 }])).toEqual({
      founders: [{ line: 1, startup_id: S, email: "X@Y.org", full_name: "" }],
    });
  });
  it("refuses an empty, non-list or oversized batch", () => {
    expect(readFounderBatch([])).toEqual({ error: expect.stringMatching(/at least one/) });
    expect(readFounderBatch("x")).toEqual({ error: expect.stringMatching(/at least one/) });
    expect(readFounderBatch(Array.from({ length: MAX_FOUNDERS_PER_CALL + 1 }, () => ({})))).toEqual({ error: expect.stringMatching(/at most 50/) });
  });
});

describe("planFounders", () => {
  it("holds real addresses when Hold invites is on, and queues them when it is off", () => {
    expect(planFounders([f()], true)[0]).toMatchObject({ initial: "held", detail: HELD_DETAIL, email: "a+foundera@merstra.com" });
    expect(planFounders([f()], false)[0]).toMatchObject({ initial: "queued", detail: null });
  });
  it("skips reserved test addresses with the reserved detail, held or not, never failed", () => {
    for (const hold of [true, false]) {
      for (const email of ["founder01@example.org", "x@example.com", "x@example.net", "x@a.test", "x@a.example", "x@a.invalid", "x@a.localhost"]) {
        expect(planFounders([f({ email })], hold)[0], email).toMatchObject({ initial: "skipped", detail: RESERVED_DETAIL });
      }
    }
  });
  it("refuses a row the server's email check refuses, with its message", () => {
    expect(planFounders([f({ email: "a@gmial.com" })], true)[0]).toEqual({ line: 2, startup_id: S, refused: "Check the address: did you mean a@gmail.com?" });
    expect(planFounders([f({ email: "nope" })], true)[0]).toMatchObject({ refused: "Enter a valid email address." });
  });
  it("refuses a row whose startup id is not a startup id", () => {
    expect(planFounders([f({ startup_id: "" })], true)[0]).toMatchObject({ refused: expect.stringMatching(/not created/) });
  });
  it("refuses the same address twice in one batch and keeps the others", () => {
    const out = planFounders([f(), f({ line: 3, email: "A+FounderA@merstra.com" }), f({ line: 4, email: "b@example.org" })], true);
    expect(out.map((p) => ("refused" in p ? "refused" : p.initial))).toEqual(["held", "refused", "skipped"]);
  });
});
