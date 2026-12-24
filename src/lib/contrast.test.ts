import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIMB_FACES } from "@/site/components/climb";

// Contrast floors for the text and control colours (WCAG 2.1 AA), read from the tokens in
// src/index.css, so a later change cannot quietly lower them. Small text: 4.5:1 (1.4.3). Borders of
// fields and switches: 3:1 (1.4.11). Applies to the public site and the app, which share the tokens.

const css = readFileSync(join(process.cwd(), "src", "index.css"), "utf8");
const theme = css.slice(css.indexOf("@theme {"), css.indexOf("\n}\n", css.indexOf("@theme {")));

/** A token's value from the @theme block. */
function token(name: string): string {
  const m = theme.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6});`));
  if (!m) throw new Error(`--color-${name} is not a 6-digit hex colour in @theme`);
  return m[1]!.toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// Cards and fields are canvas (white); sections are canvas or subtle; dark panels and the footer are ink.
const LIGHT = ["canvas", "subtle"] as const;
const DARK = ["ink"] as const;

describe("contrast floors read from src/index.css", () => {
  it("computes WCAG ratios correctly", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#707070", "#ffffff")).toBeCloseTo(4.95, 2);
  });

  it.each(["body", "muted", "faint", "muted-strong"])("small text %s is at least 4.5:1 on every light surface", (name) => {
    for (const bg of LIGHT) expect(contrast(token(name), token(bg)), `${name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["on-dark", "on-dark-muted", "on-dark-faint"])("small text %s is at least 4.5:1 on ink", (name) => {
    for (const bg of DARK) expect(contrast(token(name), token(bg)), `${name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("placeholders use faint, which meets 4.5:1 on a field's white fill", () => {
    expect(css).toMatch(/\.field::placeholder \{\s*color: var\(--color-faint\);/);
    expect(contrast(token("faint"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("field and switch borders are at least 3:1 on every light surface", () => {
    expect(css).toMatch(/\.field \{[^}]*border: 1px solid var\(--color-line-control\);/);
    for (const bg of LIGHT) expect(contrast(token("line-control"), token(bg)), `line-control on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it("a disabled field still looks disabled: lighter border, subtle fill, muted text", () => {
    const disabled = css.match(/\.field:disabled \{([^}]*)\}/)?.[1] ?? "";
    expect(disabled).toContain("border-color: var(--color-line);");
    expect(disabled).toContain("background: var(--color-subtle);");
    expect(disabled).toContain("color: var(--color-muted);");
    expect(token("line")).not.toBe(token("line-control"));
    expect(token("muted")).not.toBe(token("ink"));
  });

  it("no scope overrides the text or control tokens with a lower value", () => {
    const outside = css.replace(theme, "");
    expect(outside).not.toMatch(/--color-(muted|faint|on-dark-faint|on-dark-muted|line-control):/);
  });

  it("the numbers on the home page's climb are at least 4.5:1 on the faces they sit on", () => {
    for (const face of [CLIMB_FACES.riser, CLIMB_FACES.accent]) {
      expect(contrast(token(CLIMB_FACES.number), token(face)), `${CLIMB_FACES.number} on ${face}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the accent is unchanged", () => {
    expect(token("accent")).toBe("#b9ff5a");
  });
});
