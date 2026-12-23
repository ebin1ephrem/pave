import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXPORT_ERROR, NOT_A_FOUNDER, PRIVACY_ROLES, SAVE_ERROR, type PrivacyRecord } from "@/account/privacy";
import { NOTHING_NEEDED } from "@/auth/consent";
import type { Role, SessionUser } from "@/auth/session";
import { LOAD_FAILED } from "@/components/patterns/notice";
import { CONSENT, SHOW_MARKETING_CHOICE } from "@/content/consent";

// The signed-in person the route guard and the shell see; set per test.
let current: SessionUser | null = null;
vi.mock("@/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/auth/session")>()),
  useSession: () => ({ loading: false, user: current, programId: null, setProgramId: () => undefined, signOut: async () => undefined }),
}));

const { default: AccountPrivacy, ChoiceSwitch, DownloadMyData, PrivacyView } = await import("./privacy");
const { RequireRole } = await import("../guard");

const RECORD: PrivacyRecord = {
  hasRecord: true,
  notice: { version: "2026-12", acceptedAt: "2026-12-01T10:00:00Z" },
  research: { granted: true, version: "2026-11", decidedAt: "2026-11-20T10:00:00Z" },
  marketing: { granted: false, version: "2026-12", decidedAt: "2026-12-01T10:00:00Z" },
};
const EMPTY: PrivacyRecord = {
  hasRecord: false,
  notice: { version: null, acceptedAt: null },
  research: { granted: false, version: null, decidedAt: null },
  marketing: { granted: false, version: null, decidedAt: null },
};
const save = async () => RECORD.marketing;
/** The page as shipped: research is decided by the program; marketing follows SHOW_MARKETING_CHOICE. */
const shipped = (record: PrivacyRecord | null, role: Role | null = "founder") =>
  renderToStaticMarkup(
    <MemoryRouter>
      <PrivacyView role={role} record={record} loadError={null} onReload={() => undefined} save={save} />
    </MemoryRouter>,
  );
/** The page with the marketing choice switched back on. */
const view = (record: PrivacyRecord | null, loadError: string | null = null, role: Role | null = "founder") =>
  renderToStaticMarkup(
    <MemoryRouter>
      <PrivacyView role={role} record={record} loadError={loadError} onReload={() => undefined} save={save} showMarketing />
    </MemoryRouter>,
  );
const switches = (html: string) => html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [];

afterEach(() => vi.unstubAllEnvs());

describe("the Privacy page", () => {
  it("shows a loading state first", () => {
    const html = view(null);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Loading…");
    expect(switches(html)).toHaveLength(0);
  });

  it("shows a load failure with a way to try again", () => {
    const html = view(null, "Your privacy settings could not be loaded.");
    expect(html).toContain(LOAD_FAILED);
    expect(html).toContain("Try again");
    expect(switches(html)).toHaveLength(0);
  });

  it("shows the research notice decided by the program, and no research or marketing switch", () => {
    expect(SHOW_MARKETING_CHOICE).toBe(false);
    for (const role of PRIVACY_ROLES) {
      for (const record of [RECORD, EMPTY]) {
        const html = shipped(record, role);
        expect(html).toContain("Your program has agreed that anonymised results are used for Merstra&#x27;s research.");
        expect(switches(html)).toHaveLength(0);
        expect(html).not.toContain('data-purpose="research"');
        expect(html).not.toContain('data-purpose="marketing"');
        expect(html).not.toContain(CONSENT.purposes.research.label);
        expect(html).not.toContain(CONSENT.purposes.marketing.label);
        expect(html).not.toContain(NOT_A_FOUNDER);
      }
    }
  });

  it("shows the notice read-only with its version, and the marketing choice once switched back on", () => {
    const html = view(RECORD);
    expect(html).toContain(CONSENT.purposes.essential.label);
    expect(html).toContain(CONSENT.purposes.essential.body.replace(/'/g, "&#x27;"));
    expect(html).toContain("Version 2026-12 · Accepted");
    expect(html).toContain(CONSENT.programResearch.label);
    expect(html).not.toContain(CONSENT.purposes.research.label);
    expect(html).toContain(CONSENT.purposes.marketing.label);
    const [marketing] = switches(html);
    expect(marketing).toContain('data-purpose="marketing"');
    expect(marketing).toContain('aria-checked="false"');
    expect(html).toContain("Version 2026-12 · Chosen");
    // The notice and research use have no switch: only marketing does.
    expect(switches(html)).toHaveLength(1);
    expect(html).not.toContain(CONSENT.purposes.analytics.label);
  });

  it("lets a founder with no rows turn marketing on", () => {
    const html = view(EMPTY);
    expect(html).toContain("No acceptance on record");
    expect(html.match(/Not chosen yet/g)).toHaveLength(1);
    for (const s of switches(html)) {
      expect(s).toContain('aria-checked="false"');
      expect(s).not.toContain("aria-disabled");
    }
  });

  it("shows a manager without a record no switches and no error, and says the choices apply to founders", () => {
    for (const role of ["manager", "customer_admin", "merstra_admin"] as Role[]) {
      const html = view(EMPTY, null, role);
      expect(switches(html)).toHaveLength(0);
      expect(html).not.toContain('role="alert"');
      expect(html).not.toContain(SAVE_ERROR);
      expect(html).toContain(NOT_A_FOUNDER);
      // The same contact line as "Your data": the address or the privacy request form.
      const tail = /href="mailto:[^"]+"/.test(html) ? "write to" : "use the ";
      expect(html).toContain(`${NOT_A_FOUNDER} ${tail}`);
    }
  });

  it("still shows a founder the marketing switch, with or without a record", () => {
    for (const record of [RECORD, EMPTY]) {
      const html = view(record, null, "founder");
      expect(switches(html)).toHaveLength(1);
      expect(html).not.toContain(NOT_A_FOUNDER);
    }
  });

  it("shows the switches to another role that does have a record", () => {
    expect(switches(view(RECORD, null, "manager"))).toHaveLength(1);
  });

  it("shows the value being saved while it saves", () => {
    const html = renderToStaticMarkup(
      <ChoiceSwitch purpose="marketing" initial={RECORD.marketing} save={save} initialSave={{ status: "saving", want: true }} />,
    );
    expect(switches(html)[0]).toContain('aria-checked="true"');
    expect(switches(html)[0]).toContain('aria-busy="true"');
    expect(html).toContain("Saving…");
  });

  it("after a failed save shows the stored value again, says it was not saved, and offers Retry", () => {
    const html = renderToStaticMarkup(
      <ChoiceSwitch purpose="marketing" initial={RECORD.marketing} save={save} initialSave={{ status: "failed", want: true }} />,
    );
    expect(switches(html)[0]).toContain('aria-checked="false"');
    expect(html).toContain(SAVE_ERROR);
    expect(html).toContain(">Retry<");
  });

  it("says once how to get a copy (the button) and how to ask for deletion (the address or the form), and links the Privacy Policy", () => {
    const html = view(RECORD);
    expect(html.match(/To download a copy of your data, press Download my data\./g)).toHaveLength(1);
    expect(
      html.match(/To have your data deleted, write to <a [^>]*href="mailto:hello@getpave\.si"[^>]*>hello@getpave\.si<\/a> or use the <a [^>]*href="\/privacy-request"[^>]*>privacy request form<\/a>\./g),
    ).toHaveLength(1);
    expect(html).not.toContain("To download or delete your data");
    expect(html).not.toContain("ask your program manager");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain(">Privacy Policy<");
  });

  it("never shows a personal address in the contact line non-founders see", () => {
    const html = view(EMPTY, null, "manager");
    const mailto = /href="mailto:([^"]+)"/.exec(html)?.[1];
    if (mailto) expect(mailto.split("@")[0]).toMatch(/^(privacy|dpo|data|legal|hello|info|contact|support|help|team|office|enquiries|inquiries|admin|pave|merstra)$/);
    else expect(html).toMatch(/use the <a [^>]*href="\/privacy-request"[^>]*>privacy request form<\/a>\./);
  });

  it("outlines the wording as pending in development only", () => {
    vi.stubEnv("DEV", true);
    expect(view(RECORD)).toContain('data-pending="Consent wording: final text from the lawyer"');
    vi.stubEnv("DEV", false);
    expect(view(RECORD)).not.toContain("data-pending");
  });
});

describe("who can open /account/privacy", () => {
  const user = (role: Role): SessionUser => ({
    name: "Sample person",
    email: "sample@example.org",
    role,
    programs: [],
    tenantId: null,
    consented: true,
    consentNeeds: NOTHING_NEEDED,
    preview: false,
  });
  const open = () =>
    renderToStaticMarkup(
      <MemoryRouter initialEntries={["/account/privacy"]}>
        <Routes>
          <Route element={<RequireRole roles={PRIVACY_ROLES} />}>
            <Route path="/account/privacy" element={<AccountPrivacy />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

  for (const role of ["manager", "merstra_admin", "customer_admin", "founder"] as Role[]) {
    it(`opens for a ${role}, with the Privacy link in the shell`, () => {
      current = user(role);
      const html = open();
      expect(html).toContain(">Privacy</h1>");
      expect(html).toContain('href="/account/privacy"');
      expect(html).toContain("Loading…");
    });
  }

  it("sends a signed-out visitor away", () => {
    current = null;
    expect(open()).not.toContain(">Privacy</h1>");
  });
});

describe("Download my data", () => {
  const download = async () => "pave-my-data-2026-12-21.json";
  const render = (initial?: Parameters<typeof DownloadMyData>[0]["initial"]) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <DownloadMyData download={download} initial={initial} />
      </MemoryRouter>,
    );

  it("offers the button with one line on getting a copy and where to ask for deletion", () => {
    const html = render();
    expect(html).toMatch(/<button[^>]*>Download my data<\/button>/);
    expect(html).toContain("To download a copy of your data, press Download my data.");
    expect(html).toMatch(/To have your data deleted, write to <a [^>]*href="mailto:hello@getpave\.si"[^>]*>hello@getpave\.si<\/a> or use the <a [^>]*href="\/privacy-request"[^>]*>privacy request form<\/a>\./);
    expect(html).not.toContain(EXPORT_ERROR);
  });

  it("shows a loading state and cannot be pressed twice", () => {
    const html = render({ status: "loading" });
    const button = html.match(/<button[^>]*>[^<]*<\/button>/)?.[0] ?? "";
    expect(button).toContain("Preparing your file…");
    expect(button).toContain('aria-busy="true"');
    expect(button).toContain("disabled");
  });

  it("shows a failure with Try again", () => {
    const html = render({ status: "failed" });
    expect(html).toContain(EXPORT_ERROR);
    expect(html).toMatch(/<button[^>]*>Try again<\/button>/);
  });

  it("names the saved file once done", () => {
    expect(render({ status: "done", fileName: "pave-my-data-2026-12-21.json" })).toContain("Saved as pave-my-data-2026-12-21.json.");
  });

  it("is on the page for founders and for other roles alike", () => {
    expect(view(RECORD, null, "founder")).toContain("Download my data");
    expect(view(EMPTY, null, "manager")).toContain("Download my data");
    expect(view(EMPTY, null, "merstra_admin")).toContain("Download my data");
  });
});
