import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageTitle } from "@/lib/page-title";
import { applyHead, noindexTags } from "@/site/seo";

/** The smallest document applyHead works on. */
function fakeDocument(title: string) {
  const head = { querySelectorAll: () => [], querySelector: () => null, appendChild: () => undefined };
  return { title, head, createElement: () => ({ setAttribute: () => undefined }) } as unknown as Document;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe("page titles (WCAG 2.4.2)", () => {
  it('reads "<page name> | PAVE"', () => {
    expect(pageTitle("Sign in")).toBe("Sign in | PAVE");
    expect(pageTitle("Page not found")).toBe("Page not found | PAVE");
  });

  it("replaces the previous page's title on a page without search meta", () => {
    const doc = fakeDocument("PAVE pricing — per program, per startup, per evaluation");
    applyHead(doc, pageTitle("Page not found"), noindexTags(), null);
    expect(doc.title).toBe("Page not found | PAVE");
  });

  it("sign-in and not found set their own titles and stay out of search", () => {
    expect(readFileSync("src/pages/sign-in.tsx", "utf8")).toContain('useNoIndex("Sign in");');
    expect(readFileSync("src/pages/not-found.tsx", "utf8")).toContain('useNoIndex("Page not found");');
  });

  it("PageHeader sets the title from the page name", () => {
    expect(readFileSync("src/components/shell/app-shell.tsx", "utf8")).toContain("usePageTitle(pageTitle ?? title);");
  });

  it("every signed-in screen sets a title", () => {
    const shells = [...files("src/pages"), ...files("src/components")].filter((f) => readFileSync(f, "utf8").includes("<AppShell"));
    expect(shells.length).toBeGreaterThan(15);
    for (const f of shells) expect(readFileSync(f, "utf8"), f).toContain("<PageHeader");
    // Screens without the app shell: the route guard's loading screen, the data notice, no access.
    expect(readFileSync("src/pages/guard.tsx", "utf8")).toContain('usePageTitle(loading ? "Loading" : null);');
    expect(readFileSync("src/pages/consent.tsx", "utf8")).toContain("usePageTitle(CONSENT.title);");
    expect(readFileSync("src/pages/section.tsx", "utf8")).toContain('"No access"');
  });

  it("a heading that holds a name never becomes the tab title", () => {
    for (const f of [...files("src/pages"), ...files("src/components")]) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/<PageHeader\b[\s\S]*?\/>/g)) {
        const title = /\btitle=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(m[0])?.[1] ?? "";
        if (/\.name\b|Name\b/.test(title)) expect(m[0], `${f}: ${title}`).toMatch(/\bpageTitle="[^"]+"/);
      }
    }
  });
});
