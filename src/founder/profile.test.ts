import { describe, expect, it } from "vitest";
import type { Checkpoint, Enrollment } from "./api";
import { SITE } from "@/site/config";
import { checkCofounder, checkpointCards, checkpointStatusLabel, displayWebsite, nextStep, noAccessMessage, pickStartup, type FounderStartup } from "./profile";

const cp = (type: Checkpoint["type"], status: Checkpoint["status"]): Checkpoint => ({ id: type, type, status, submitted_at: null });
const enrollment = (checkpoints: Checkpoint[], open: Checkpoint["type"][], setup: Enrollment["setup"] = "full"): Enrollment => ({
  id: "e",
  tenant_id: "t",
  program_id: "p",
  startupName: "A",
  setup,
  checkpoints,
  windows: Object.fromEntries(open.map((t) => [t, { is_open: true, due_date: null }])),
});
const all = (b: Checkpoint["status"], m: Checkpoint["status"] = "not_started", e: Checkpoint["status"] = "not_started") => [cp("benchmark", b), cp("midline", m), cp("endline", e)];

describe("nextStep", () => {
  it("says so when the startup is not enrolled", () => {
    expect(nextStep(null)).toEqual({ kind: "no_enrollment" });
  });
  it("offers to start the Benchmark when its window is open", () => {
    expect(nextStep(enrollment(all("not_started"), ["benchmark"]))).toEqual({ kind: "go", type: "benchmark", name: "Benchmark", label: "Start Benchmark" });
  });
  it("offers to continue a Benchmark in progress", () => {
    expect(nextStep(enrollment(all("in_progress"), ["benchmark"]))).toEqual({ kind: "go", type: "benchmark", name: "Benchmark", label: "Continue Benchmark" });
  });
  it("says the Benchmark is not open when no window is", () => {
    expect(nextStep(enrollment(all("not_started"), []))).toEqual({ kind: "not_open", type: "benchmark", name: "Benchmark" });
  });
  it("does not skip ahead to a later checkpoint while the Benchmark is unfinished", () => {
    expect(nextStep(enrollment(all("not_started"), ["midline"]))).toEqual({ kind: "not_open", type: "benchmark", name: "Benchmark" });
  });
  it("moves on once the Benchmark is submitted", () => {
    expect(nextStep(enrollment(all("submitted"), ["midline"]))).toEqual({ kind: "go", type: "midline", name: "Midline", label: "Start Midline" });
    expect(nextStep(enrollment(all("reviewed", "submitted", "submitted"), []))).toEqual({ kind: "done" });
  });
});

describe("an Evaluation-only program", () => {
  // The program has only its Benchmark switched on; loadEnrollment already leaves the others out.
  const evaluation = (status: Checkpoint["status"], open: Checkpoint["type"][]) => enrollment([cp("benchmark", status)], open, "evaluation");
  const noCheckpointNames = (text: string) => expect(text).not.toMatch(/Benchmark|Midline|Endline/);

  it("names the next step Evaluation, open or not", () => {
    const go = nextStep(evaluation("not_started", ["benchmark"]));
    expect(go).toEqual({ kind: "go", type: "benchmark", name: "Evaluation", label: "Start Evaluation" });
    const closed = nextStep(evaluation("in_progress", []));
    expect(closed).toEqual({ kind: "not_open", type: "benchmark", name: "Evaluation" });
    noCheckpointNames(JSON.stringify([go, closed]));
  });

  it("shows one card called Evaluation, without a 1 of 3 counter", () => {
    const cards = checkpointCards(evaluation("submitted", []));
    expect(cards.map((c) => [c.name, c.position])).toEqual([["Evaluation", null]]);
    noCheckpointNames(JSON.stringify(cards.map((c) => [c.name, c.position])));
  });

  it("counts only the switched-on checkpoints in other programs", () => {
    const twoStep = enrollment([cp("benchmark", "submitted"), cp("endline", "not_started")], [], "benchmark_endline");
    expect(checkpointCards(twoStep).map((c) => [c.name, c.position])).toEqual([
      ["Benchmark", "Checkpoint 1 of 2"],
      ["Endline", "Checkpoint 2 of 2"],
    ]);
    expect(checkpointCards(enrollment(all("submitted"), [])).map((c) => c.position)).toEqual(["Checkpoint 1 of 3", "Checkpoint 2 of 3", "Checkpoint 3 of 3"]);
  });
});

describe("checkpointStatusLabel", () => {
  it("describes each state", () => {
    expect(checkpointStatusLabel(cp("benchmark", "not_started"), true)).toBe("Open, not started");
    expect(checkpointStatusLabel(cp("benchmark", "not_started"), false)).toBe("Not open yet");
    expect(checkpointStatusLabel(cp("benchmark", "in_progress"), false)).toBe("Closed for now");
    expect(checkpointStatusLabel(cp("benchmark", "submitted"), false)).toBe("Submitted");
    expect(checkpointStatusLabel(cp("benchmark", "reviewed"), true)).toBe("Reviewed");
  });
});

describe("pickStartup", () => {
  const s = (id: string, programIds: string[]): FounderStartup => ({ id, name: id, sector: null, website: null, founded_year: null, programIds });
  it("returns null when the founder has no startup", () => {
    expect(pickStartup([], "p1")).toBeNull();
  });
  it("prefers the startup enrolled in the selected program", () => {
    expect(pickStartup([s("a", ["p1"]), s("b", ["p2"])], "p2")?.id).toBe("b");
  });
  it("falls back to the first startup, enrolled or not", () => {
    expect(pickStartup([s("a", []), s("b", ["p2"])], null)?.id).toBe("a");
    expect(pickStartup([s("a", [])], "p9")?.id).toBe("a");
  });
});

describe("displayWebsite", () => {
  it("drops the scheme and a trailing slash", () => {
    expect(displayWebsite("https://startup.io/")).toBe("startup.io");
    expect(displayWebsite(null)).toBeNull();
  });
});

describe("checkCofounder", () => {
  const one = ["founder@startup.io"];
  it("accepts a personal address", () => {
    expect(checkCofounder({ name: "Priya", email: " Priya@Startup.io " }, one)).toEqual({ ok: true, email: "priya@startup.io", shared: false });
  });
  it("asks for confirmation for a shared mailbox", () => {
    expect(checkCofounder({ name: "Team", email: "info@startup.io" }, one)).toEqual({ ok: true, email: "info@startup.io", shared: true });
  });
  it("requires a name and a valid address", () => {
    const r = checkCofounder({ name: " ", email: "not-an-email" }, one);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual({ name: "Enter their name.", email: "Enter a valid email address." });
  });
  it("uses the server's typo check", () => {
    const r = checkCofounder({ name: "Priya", email: "priya@gmial.com" }, one);
    expect(!r.ok && r.errors.email).toMatch(/gmail\.com/);
  });
  it("refuses someone who is already a founder", () => {
    const r = checkCofounder({ name: "Again", email: "FOUNDER@startup.io" }, one);
    expect(!r.ok && r.errors.email).toBe("This person is already a founder of this startup.");
  });
  it("refuses a sixth founder", () => {
    const five = ["a@s.io", "b@s.io", "c@s.io", "d@s.io", "e@s.io"];
    expect(checkCofounder({ name: "Sixth", email: "f@s.io" }, five.slice(0, 4)).ok).toBe(true);
    const r = checkCofounder({ name: "Sixth", email: "f@s.io" }, five);
    expect(!r.ok && r.errors.email).toBe("A startup can have at most 5 founders.");
  });
});

describe("noAccessMessage", () => {
  it("names the contact address from SITE.contactEmail", () => {
    const text = noAccessMessage("someone@startup.io", SITE.contactEmail);
    expect(text).toContain(`email us at ${SITE.contactEmail}.`);
    expect(text).toMatch(/no longer linked to a startup/);
  });
  it("leaves the address out when none is configured", () => {
    expect(noAccessMessage("someone@startup.io", null)).not.toMatch(/email us/);
  });
});
