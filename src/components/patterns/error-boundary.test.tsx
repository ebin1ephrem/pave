import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installTestDom, type TestNode } from "@/lib/test-dom";
import { SITE } from "@/site/config";

vi.mock("@/auth/session", () => ({ ROLE_HOME: { founder: "/founder" }, useSession: () => ({ user: { role: "founder" } }) }));

// Error boundaries only work in the browser renderer, so the real one runs here on a small test document.
let root: { render(n: ReactNode): void; unmount(): void };
let page: TestNode;
let flush: (fn: () => void) => void;
const reload = vi.fn();

beforeEach(async () => {
  ({ page } = installTestDom({ location: { reload } }));
  vi.spyOn(console, "error").mockImplementation(() => undefined); // React reports the caught error there.
  vi.resetModules();
  const { flushSync } = await import("react-dom");
  root = (await import("react-dom/client")).createRoot(page as unknown as Element);
  flush = (fn) => flushSync(fn);
});
afterEach(() => {
  flush(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const Broken = (): ReactNode => {
  throw new Error("secret detail: relation scores does not exist");
};

describe("a screen that throws while rendering", () => {
  it("shows the error page, with no technical text", async () => {
    const { ErrorBoundary } = await import("./error-boundary");
    flush(() => root.render(<ErrorBoundary><Broken /></ErrorBoundary>));
    expect(page.all("H1").map((h) => h.textContent)).toEqual(["Something went wrong."]);
    expect(page.all("P").map((p) => p.textContent)).toEqual([`Try again, or write to ${SITE.contactEmail}.`]);
    expect(page.all("BUTTON").map((b) => b.textContent)).toEqual(["Try again"]);
    expect(page.all("A").map((a) => a.attrs.href)).toEqual(["/", `mailto:${SITE.contactEmail}`, "/"]);
    expect(page.textContent).toContain("Back to PAVE");
    expect(page.textContent).not.toMatch(/secret detail|Error|\bat \w+/);
  });

  it("leaves a screen that works alone", async () => {
    const { ErrorBoundary } = await import("./error-boundary");
    flush(() => root.render(<ErrorBoundary><p>Rows</p></ErrorBoundary>));
    expect(page.textContent).toBe("Rows");
  });

  it("inside a routed area, is left behind on moving to another address", async () => {
    const { AreaBoundary } = await import("./error-boundary");
    const { MemoryRouter, Route, Routes, useNavigate } = await import("react-router-dom");
    let go: (to: string) => void = () => undefined;
    const Nav = () => ((go = useNavigate()), null);
    flush(() =>
      root.render(
        <MemoryRouter initialEntries={["/founder/plan"]}>
          <Nav />
          <Routes>
            <Route element={<AreaBoundary />}>
              <Route path="/founder/plan" element={<Broken />} />
              <Route path="/founder" element={<p>Overview</p>} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
    expect(page.textContent).toContain("Something went wrong.");
    expect(page.all("A").at(-1)!.attrs.href).toBe("/founder");
    go("/founder");
    // The router changes page in a transition, so not at once.
    await vi.waitFor(() => expect(page.textContent).toBe("Overview"));
  });
});

describe("the error page", () => {
  it("reloads on Try again", async () => {
    const { ErrorPage } = await import("./error-boundary");
    const { Button } = await import("@/components/ui/button");
    const found: (() => void)[] = [];
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      const el = n as { type?: unknown; props?: { onClick?: () => void; children?: unknown } } | null;
      if (!el?.props) return;
      if (el.type === Button && el.props.onClick) found.push(el.props.onClick);
      walk(el.props.children);
    };
    const Probe = () => (walk(ErrorPage({})), null);
    renderToStaticMarkup(<Probe />);
    expect(found).toHaveLength(1);
    found[0]!();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("goes to the role's home page, or the public one when that page itself failed", async () => {
    const { homeAfterError } = await import("./error-boundary");
    expect(homeAfterError("/founder", "/founder/plan")).toBe("/founder");
    expect(homeAfterError("/founder", "/founder")).toBe("/");
    expect(homeAfterError(null, "/pricing")).toBe("/");
  });

  it("is around the whole app and around every routed area", () => {
    const app = readFileSync("src/App.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(app).toMatch(/return \(\n\s*<ErrorBoundary>\n\s*<SessionProvider>/);
    // No route stands directly under <Routes> without a boundary.
    const top = app.split("\n").filter((l) => /^ {10}<Route /.test(l)).map((l) => l.trim());
    const under = app.split("\n").filter((l) => /^ {12}<Route /.test(l)).map((l) => l.trim());
    expect([...top, ...under].filter((l) => l === "<Route element={<AreaBoundary />}>")).toHaveLength(8);
    expect(under.filter((l) => l !== "<Route element={<AreaBoundary />}>")).toEqual([]);
  });

  it("marks every new word as pending Ebin", () => {
    const copy = readFileSync("src/content/app-copy.ts", "utf8").split(/\r?\n/);
    for (const line of copy.filter((l) => /:\s*"|= "/.test(l))) expect(line).toMatch(/\/\/ pending Ebin$/);
  });
});
