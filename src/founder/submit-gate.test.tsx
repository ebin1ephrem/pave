import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseRow } from "@/founder/api";
import { installTestDom, type TestNode } from "@/lib/test-dom";
import { QUESTIONS } from "@/scoring/framework";
import { questionsLeft, submitGate } from "./submit-gate";

// Mounts the real form (src/pages/founder/form.tsx), as the founder and as a manager. Only the
// loading and saving calls and the page frame are stand-ins.
const api = vi.hoisted(() => ({ rows: [] as unknown[], save: vi.fn(async () => undefined), submit: vi.fn(async () => undefined) }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));
vi.mock("@/auth/session", () => ({ ROLE_HOME: {}, useSession: () => ({ user: { role: "founder", programs: [], preview: false }, programId: "p1" }) }));
vi.mock("@/manager/collab", () => ({ listComments: async () => [], addComment: async () => undefined }));
vi.mock("@/components/shell/app-shell", () => {
  const Pass = ({ children, actions }: { children?: ReactNode; actions?: ReactNode }) => <div>{actions}{children}</div>;
  return { AppShell: Pass, PageBody: Pass, PageHeader: Pass };
});
vi.mock("@/founder/api", async (orig) => {
  const enrollment = { id: "e1", startupName: "Sample", setup: "full", checkpoints: [{ id: "cp", type: "benchmark", status: "in_progress", submitted_at: null }], windows: { benchmark: { is_open: true } } };
  return {
    ...(await orig<object>()),
    loadEnrollment: async () => enrollment,
    loadEnrollmentById: async () => enrollment,
    loadCheckpointData: async () => ({ responses: api.rows, evidence: [] }),
    saveResponse: api.save,
    submitCheckpoint: api.submit,
  };
});

const ALL = QUESTIONS.questions;
/** Every question answered, apart from the ones named. */
const answeredExcept = (...ids: string[]): ResponseRow[] =>
  ALL.filter((q) => !ids.includes(q.id)).map((q) => ({ question_id: q.id, option_id: q.options[0]!.id, narrative: null, carry_status: null }));

let dom: ReturnType<typeof installTestDom>;
let root: { render(n: ReactNode): void; unmount(): void };
let createRoot: (at: Element) => typeof root;
let mountForm: (asManager: boolean) => Promise<void>;

beforeAll(async () => {
  dom = installTestDom();
  ({ createRoot } = await import("react-dom/client"));
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const { default: FounderForm } = await import("@/pages/founder/form");
  mountForm = async (asManager) => {
    const at = asManager ? "/manager/startups/e1/assessment/benchmark" : "/founder/assessment/benchmark";
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/founder/assessment/:type" element={<FounderForm />} />
          <Route path="/manager/startups/:enrollmentId/assessment/:type" element={<FounderForm asManager />} />
          <Route path="*" element={<p>Left the form</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await vi.waitFor(() => expect(dom.page.textContent).toContain("Step "));
  };
});
beforeEach(() => {
  api.save.mockClear();
  api.submit.mockClear();
  root = createRoot(dom.page as unknown as Element);
});
afterEach(async () => {
  root.unmount();
  await vi.waitFor(() => expect(dom.page.childNodes).toHaveLength(0));
});
afterAll(() => vi.unstubAllGlobals());

const button = (label: string | RegExp): TestNode | undefined =>
  dom.page.all("BUTTON").find((b) => (typeof label === "string" ? b.textContent.trim() === label : label.test(b.textContent)));
const press = async (label: string | RegExp) => {
  dom.click(button(label)!);
  await new Promise((r) => setTimeout(r, 0));
};
const toLastStep = async () => {
  await press(/^06/);
  await vi.waitFor(() => expect(button("Submit Benchmark")).toBeTruthy());
};
/** The marks on the questions of the step that is showing. */
const marks = () => dom.page.all("P").filter((p) => p.attrs.id?.endsWith("-unanswered"));
const CUS3 = ALL.filter((q) => q.dimension === "CUS")[2]!;
const CAP2 = ALL.filter((q) => q.dimension === "CAP")[1]!;

describe("a founder submits only when every question is answered", () => {
  it("keeps Submit off with one question empty, says how many are left, and asks nothing when pressed", async () => {
    api.rows = answeredExcept(CUS3.id);
    await mountForm(false);
    await toLastStep();
    expect(button("Submit Benchmark")!.attrs["aria-disabled"]).toBe("true");
    const described = button("Submit Benchmark")!.attrs["aria-describedby"]!;
    expect(dom.page.find((n) => n.attrs.id === described)!.textContent).toContain("1 question left");
    await press("Submit Benchmark");
    expect(dom.page.textContent).not.toContain("Submit and lock?");
    expect(api.submit).not.toHaveBeenCalled();
  });

  it("turns Submit on when all are answered, with no detail and no evidence", async () => {
    api.rows = answeredExcept();
    await mountForm(false);
    await toLastStep();
    expect(button("Submit Benchmark")!.attrs["aria-disabled"]).toBeUndefined();
    expect(dom.page.textContent).not.toMatch(/questions? left/);
    await press("Submit Benchmark");
    await vi.waitFor(() => expect(button("Yes, submit")).toBeTruthy());
    await press("Yes, submit");
    await vi.waitFor(() => expect(api.submit).toHaveBeenCalledWith("cp"));
  });

  it("the jump control shows, scrolls to and focuses the first empty question, and reads out where it went", async () => {
    api.rows = answeredExcept(CUS3.id, CAP2.id);
    await mountForm(false);
    await toLastStep();
    await press("Go to the first unanswered question");
    await vi.waitFor(() => expect(dom.doc.activeElement?.attrs.id).toBe(`q-${CUS3.id}-label`));
    expect(dom.doc.activeElement!.scrollIntoView).toHaveBeenCalled();
    expect(dom.doc.activeElement!.attrs["aria-describedby"]).toBe(`q-${CUS3.id}-unanswered`);
    const live = dom.page.find((n) => n.attrs.id === "submit-announce")!;
    expect(live.attrs.role).toBe("status");
    expect(live.textContent).toBe("Customer, question 3. Not answered yet.");
  });

  it("marks nothing while filling in; marks after a try to submit, and unmarks once answered", async () => {
    api.rows = answeredExcept(CAP2.id);
    await mountForm(false);
    await toLastStep();
    expect(marks()).toHaveLength(0);
    await press("Submit Benchmark");
    await vi.waitFor(() => expect(marks().map((m) => m.attrs.id)).toEqual([`q-${CAP2.id}-unanswered`]));
    expect(dom.page.find((n) => n.attrs.id === "submit-announce")!.textContent).toBe("1 question left. Unanswered questions are now marked.");
    // Answer it: saved at once, unmarked, and Submit is on.
    dom.click(dom.page.all("INPUT").find((i) => i.name === `q-${CAP2.id}`)!);
    await vi.waitFor(() => expect(marks()).toHaveLength(0));
    expect(button("Submit Benchmark")!.attrs["aria-disabled"]).toBeUndefined();
    await vi.waitFor(() => expect(api.save).toHaveBeenCalled());
  });

  it("a partial draft still saves each answer, with nothing marked", async () => {
    api.rows = [];
    await mountForm(false);
    dom.click(dom.page.all("INPUT")[0]!);
    await vi.waitFor(() => expect(api.save).toHaveBeenCalledOnce());
    expect(marks()).toHaveLength(0);
    expect(api.submit).not.toHaveBeenCalled();
  });

  it("takes the question back if an answer is cleared while it asks to confirm", async () => {
    api.rows = answeredExcept();
    await mountForm(false);
    await toLastStep();
    await press("Submit Benchmark");
    await vi.waitFor(() => expect(button("Yes, submit")).toBeTruthy());
    await press("Clear answer");
    await vi.waitFor(() => expect(button("Submit Benchmark")?.attrs["aria-disabled"]).toBe("true"));
    expect(button("Yes, submit")).toBeUndefined();
  });
});

describe("a manager filling in on the founder's behalf", () => {
  it("can still submit a partial set, and sees no count, jump control or marks", async () => {
    api.rows = answeredExcept(CUS3.id, CAP2.id);
    await mountForm(true);
    await toLastStep();
    expect(button("Submit Benchmark")!.attrs["aria-disabled"]).toBeUndefined();
    expect(dom.page.textContent).not.toMatch(/questions? left/);
    expect(button("Go to the first unanswered question")).toBeUndefined();
    expect(dom.page.textContent).toContain("Unanswered questions are recorded as unanswered.");
    await press("Submit Benchmark");
    await vi.waitFor(() => expect(button("Yes, submit")).toBeTruthy());
    expect(marks()).toHaveLength(0);
    await press("Yes, submit");
    await vi.waitFor(() => expect(api.submit).toHaveBeenCalledWith("cp"));
  });
});

describe("the rule itself", () => {
  it("applies to founders only", () => {
    const u = { id: "cus.x", dimension: "CUS", dimensionName: "Customer", step: 0, number: 1 };
    expect(submitGate({ asManager: false, progress: { unanswered: [u] } })).toEqual({ left: 1, first: u });
    expect(submitGate({ asManager: false, progress: { unanswered: [] } })).toEqual({ left: 0, first: null });
    expect(submitGate({ asManager: true, progress: { unanswered: [u] } })).toEqual({ left: 0, first: null });
    expect([questionsLeft(1), questionsLeft(50)]).toEqual(["1 question left", "50 questions left"]);
    expect(ALL).toHaveLength(50);
  });

  it("the form is the only screen that submits a checkpoint", () => {
    const form = readFileSync("src/pages/founder/form.tsx", "utf8");
    expect(form.match(/\bsubmitCheckpoint\(/g)).toHaveLength(1);
    expect(form.indexOf("if (submitGate(")).toBeLessThan(form.indexOf("await submitCheckpoint("));
  });
});
