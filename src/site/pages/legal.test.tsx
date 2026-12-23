import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SITE } from "@/site/config";
import { LEGAL_UPDATED, PRIVACY, TERMS, type LegalDocument } from "@/site/legal-content";
import Legal from "./legal";

const ROOT = join(__dirname, "..", "..", "..");
const render = (kind: "privacy" | "terms") => renderToStaticMarkup(<MemoryRouter><Legal kind={kind} /></MemoryRouter>);
/** The page's visible text, tags dropped and entities decoded. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

afterEach(() => vi.unstubAllEnvs());

/** The source file as lines of plain text: headings, paragraphs, list items and table rows. */
function sourceLines(file: string): string[] {
  return readFileSync(join(ROOT, "docs", "legal-source", file), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith("# ") && !/^\|\s*-/.test(l))
    .map((l) =>
      l
        .replace(/^## /, "")
        .replace(/^- /, "")
        .replace(/^\|\s*(.*?)\s*\|$/, (_, cells: string) => cells.split(/\s*\|\s*/).join(" | "))
        .replace(/\*\*/g, ""),
    );
}

/** The content module as the same lines. */
function contentLines(doc: LegalDocument): string[] {
  const lines = [`Last updated: ${LEGAL_UPDATED}`];
  for (const s of doc.sections) {
    lines.push(s.heading);
    for (const b of s.blocks) {
      if (b.type === "p") lines.push(b.text);
      if (b.type === "ul") lines.push(...b.items);
      if (b.type === "table") lines.push(b.head.join(" | "), ...b.rows.map((r) => r.join(" | ")));
    }
  }
  return lines.map((l) => l.replace(/\*\*/g, ""));
}

describe("the legal pages: final text", () => {
  it("are the source documents word for word, with the same sections, lists and tables", () => {
    expect(contentLines(PRIVACY)).toEqual(sourceLines("privacy.md"));
    expect(contentLines(TERMS)).toEqual(sourceLines("terms.md"));
  });

  it("are titled Privacy Policy and Terms of Use, without the draft label", () => {
    expect(render("privacy")).toMatch(/<h1[^>]*>Privacy Policy<\/h1>/);
    expect(render("terms")).toMatch(/<h1[^>]*>Terms of Use<\/h1>/);
    for (const kind of ["privacy", "terms"] as const) expect(render(kind)).not.toMatch(/launch draft/i);
  });

  it("show one Last updated date, from one constant", () => {
    expect(LEGAL_UPDATED).toBe("24 December 2026");
    for (const kind of ["privacy", "terms"] as const) {
      expect(text(render(kind))).toContain(`Last updated: ${LEGAL_UPDATED}`);
    }
    const source = readFileSync(join(__dirname, "..", "legal-content.ts"), "utf8");
    expect(source.match(/24 December 2026/g)).toHaveLength(1);
  });

  it("render the retention and processor tables as tables, with column and row headers", () => {
    const html = render("privacy");
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html).toMatch(/<th scope="col"[^>]*>Provider<\/th><th scope="col"[^>]*>What for<\/th><th scope="col"[^>]*>Where<\/th>/);
    expect(html).toMatch(/<th scope="row"[^>]*>Supabase<\/th><td[^>]*>Database, sign-in, files and server functions<\/td><td[^>]*>Region West EU \(Ireland\)<\/td>/);
    expect(html).toMatch(/<th scope="col"[^>]*>Data<\/th><th scope="col"[^>]*>Kept<\/th>/);
    expect(html).toMatch(/<th scope="row"[^>]*>Demo, sample, footer and contact enquiries \(including the phone number if given\)<\/th><td[^>]*>12 months after the request<\/td>/);
    expect(html.match(/<tbody>[\s\S]*?<\/tbody>/g)?.map((b) => b.match(/<tr/g)?.length)).toEqual([6, 8]);
    expect(render("terms")).not.toContain("<table");
  });

  it("render lists as lists and bold as bold", () => {
    const html = render("privacy");
    expect(html.match(/<ul/g)).toHaveLength(5);
    expect(html).toContain('<strong class="font-semibold">Merstra Consulting Pvt. Ltd.</strong>');
    expect(html).toContain('<strong class="font-semibold">within 14 days</strong>');
    expect(html).not.toContain("**");
  });

  it("link the contact address and the pages named in the text", () => {
    for (const kind of ["privacy", "terms"] as const) {
      expect(render(kind)).toContain(`href="mailto:${SITE.contactEmail}"`);
    }
    expect(render("privacy")).toMatch(/<a [^>]*href="\/privacy-request"[^>]*>getpave\.si\/privacy-request<\/a>/);
    expect(render("terms")).toMatch(/<a [^>]*href="\/account\/privacy"[^>]*>getpave\.si\/account\/privacy<\/a>/);
  });

  it("contain no square-bracket placeholder, no \"pending\" and no \"CONFIRM\", in development or production", () => {
    for (const dev of [true, false]) {
      vi.stubEnv("DEV", dev);
      for (const kind of ["privacy", "terms"] as const) {
        const html = render(kind);
        expect(text(html)).not.toMatch(/\[[^\]]*\]/);
        expect(html).not.toMatch(/pending/i);
        expect(html).not.toMatch(/CONFIRM/);
      }
    }
  });
});
