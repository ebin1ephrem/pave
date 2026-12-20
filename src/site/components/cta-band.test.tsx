import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Offices } from "./primitives";
import { CtaBand, showsCtaBand } from "./site-layout";

const html = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

describe("the closing call-to-action band", () => {
  it("is left off the Book a demo and Unsubscribe pages, and shown elsewhere", () => {
    for (const p of ["/demo", "/demo/", "/unsubscribe"]) expect(showsCtaBand(p), p).toBe(false);
    for (const p of ["/", "/product", "/framework", "/pricing", "/faq", "/about", "/who-its-for"]) expect(showsCtaBand(p), p).toBe(true);
  });

  it("has no eyebrow, and on the framework page no link back to the framework", () => {
    const home = html(<CtaBand pathname="/" />);
    expect(home).not.toContain("Get started");
    expect(home).toContain('href="/framework"');
    expect(home).toContain('href="/demo"');
    const framework = html(<CtaBand pathname="/framework" />);
    expect(framework).not.toContain('href="/framework"');
    expect(framework).toContain('href="/demo"');
  });
});

describe("the offices line", () => {
  it("separates offices with a comma, not a middle dot, and stacks them on small screens", () => {
    const out = html(<Offices offices={["Kochi, India", "Stockholm, Sweden"]} />);
    expect(out).not.toContain("·");
    expect(out).toBe(
      '<span class="block sm:inline">Kochi, India<span class="max-sm:hidden">, </span></span><span class="block sm:inline">Stockholm, Sweden</span>',
    );
  });
});
