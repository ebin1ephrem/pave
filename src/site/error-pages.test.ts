import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE } from "./config";

// The server's own error pages (public/errors), named by ErrorDocument lines in public/.htaccess.
const CODES = ["403", "500", "503"];
const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/index.css");

describe("the server error pages", () => {
  it("has exactly one ErrorDocument line per page, and none for 404", () => {
    const lines = read("public/.htaccess").split(/\r?\n/).filter((l) => /^\s*ErrorDocument/.test(l));
    expect(lines).toEqual(CODES.map((c) => `ErrorDocument ${c} /errors/${c}.html`));
  });

  it.each(CODES)("%s.html stands alone: no script, and nothing to fetch", (code) => {
    const html = read(`public/errors/${code}.html`);
    expect(html).not.toMatch(/<script|<img|<iframe|@import|@font-face|url\(|\son\w+=|https?:/i);
    expect([...html.matchAll(/<link[^>]*>/g)].map((m) => m[0])).toEqual(['<link rel="icon" href="data:,">']);
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("Wording: pending Ebin.");
    expect(html).toContain(`href="mailto:${SITE.contactEmail}"`);
    expect(html).toMatch(/<a class="button[^"]*" href="\/">Back to PAVE<\/a>/);
  });

  it.each(CODES)("%s.html uses the design tokens' own values, and no other colour", (code) => {
    const html = read(`public/errors/${code}.html`);
    const root = /:root \{([^}]*)\}/.exec(html)![1]!;
    const tokens = [...root.matchAll(/(--[a-z0-9-]+): ([^;]+);/g)];
    expect(tokens.length).toBeGreaterThan(5);
    for (const [, name, value] of tokens) expect(css, name).toContain(`${name}: ${value};`);
    expect(html.replace(root, "")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
