import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { nextAuditQuery } from "@/admin/audit";
import { NOTHING_NEEDED } from "@/auth/consent";
import type { Role, SessionUser } from "@/auth/session";
import { LOAD_FAILED } from "@/components/patterns/notice";

// Every screen below had a load error with no way to try again (docs/dead-end-audit-2026-12-21.md,
// rows 5, 13, 34 and 35). Each must now show the shared failed-load message with "Try again".

let current: SessionUser | null = null;
vi.mock("@/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/auth/session")>()),
  useSession: () => ({ loading: false, user: current, programId: "p1", setProgramId: () => undefined, signOut: async () => undefined }),
}));
// The founder pages share one enrollment load: make it fail.
vi.mock("@/founder/use-enrollment", () => ({
  useEnrollment: () => ({ status: "error", enrollment: null, reload: () => undefined }),
}));

const user = (role: Role): SessionUser => ({
  name: "Sample person",
  email: "sample@example.org",
  role,
  programs: [{ id: "p1", name: "Sample program", tenant: "Sample incubator", checkpointSetup: "full" }],
  tenantId: role === "merstra_admin" ? null : "t1",
  consented: true,
  consentNeeds: NOTHING_NEEDED,
  preview: false,
});

const { default: FounderAssessment } = await import("./founder/assessment");
const { default: FounderOverview } = await import("./founder/overview");
const { default: FounderPlan } = await import("./founder/plan");
const { default: FounderProfile, Founders } = await import("./founder/profile");
const { default: FounderEvidence } = await import("./founder/evidence");
const { default: FounderForm } = await import("./founder/form");
const { EmailSettings } = await import("./founder/email-settings");
const { default: AdminAudit } = await import("./admin/audit");
const { AdminAccessGate } = await import("@/components/admin/access-gate");

const render = (node: React.ReactNode, at = "/") => renderToStaticMarkup(<MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>);
const offersTryAgain = (html: string) => {
  expect(html).toContain(LOAD_FAILED);
  expect(html).toMatch(/<button[^>]*>Try again<\/button>/);
  expect(html).not.toMatch(/reload the page/i);
};

describe("founder screens offer Try again after a failed load", () => {
  const pages: [string, React.ReactNode][] = [
    ["Assessment list", <FounderAssessment />],
    ["Overview", <FounderOverview />],
    ["90-day plan", <FounderPlan />],
    ["Startup page", <FounderProfile />],
    ["Evidence", <FounderEvidence />],
  ];
  for (const [name, page] of pages) {
    it(name, () => {
      current = user("founder");
      offersTryAgain(render(page));
    });
  }

  it("Founders list on the Startup page", () => {
    offersTryAgain(render(<Founders startupId="s1" initialFailed />));
  });

  it("Email settings", () => {
    offersTryAgain(render(<EmailSettings initialLoadError="Your email settings could not be loaded." />));
  });

  it("the checkpoint form", () => {
    current = user("founder");
    const html = render(
      <Routes>
        <Route path="/founder/assessment/:type" element={<FounderForm initialLoadState="error" />} />
      </Routes>,
      "/founder/assessment/benchmark",
    );
    offersTryAgain(html);
  });
});

describe("the manager's form offers Try again after a failed load", () => {
  for (const role of ["manager", "customer_admin"] as Role[]) {
    it(`for a ${role}`, () => {
      current = user(role);
      const html = render(
        <Routes>
          <Route path="/manager/startups/:enrollmentId/assessment/:type" element={<FounderForm asManager initialLoadState="error" />} />
        </Routes>,
        "/manager/startups/e1/assessment/benchmark",
      );
      offersTryAgain(html);
    });
  }
});

describe("the audit page", () => {
  it("offers Try again after a failed load, without the raw error text", () => {
    current = user("merstra_admin");
    const html = render(<AdminAudit initialError="permission denied for table audit_log" />);
    offersTryAgain(html);
    expect(html).not.toContain("permission denied");
  });

  it("loads again on Apply, Clear or Try again, even with the same filters", () => {
    const blank = { who: "", action: "", table: "", from: "", to: "" };
    const first = { filters: blank, run: 0 };
    const again = nextAuditQuery(first, blank);
    expect(again).not.toBe(first);
    expect(again.filters).toEqual(blank);
    expect(again.filters).not.toBe(blank);
    expect(nextAuditQuery(again, again.filters).run).toBe(2);
  });
});

describe("the Merstra admin access gate", () => {
  it("offers Try again after a failed load, and still a way back", () => {
    current = user("merstra_admin");
    const html = render(
      <Routes>
        <Route path="/manager/startups/:enrollmentId" element={<AdminAccessGate initialState="error"><p>Startup data</p></AdminAccessGate>} />
      </Routes>,
      "/manager/startups/e1",
    );
    offersTryAgain(html);
    expect(html).toContain('href="/manager"');
    expect(html).not.toContain("Startup data");
  });
});
