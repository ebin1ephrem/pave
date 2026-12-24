import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIMB_FACES, CLIMB_ROW_TOKENS } from "@/site/components/climb";
import { JOURNEY_TOKENS } from "@/site/components/journey";
import { DIMMED } from "@/site/motion/climb-motion";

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

/** color-mix(in srgb, a p%, b): per channel, in sRGB. */
function mix(a: string, p: number, b: string): string {
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round((ch(a, i) * p + ch(b, i) * (100 - p)) / 100).toString(16).padStart(2, "0")).join("");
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

  it("the numbers on the home page's climb are at least 4.5:1 on every face fill and shade, lightest to darkest", () => {
    const flat = [CLIMB_FACES.top, CLIMB_FACES.left, CLIMB_FACES.front, CLIMB_FACES.right, CLIMB_FACES.back, CLIMB_FACES.accent];
    for (const face of flat) expect(contrast(token(CLIMB_FACES.number), token(face)), `${CLIMB_FACES.number} on ${face}`).toBeGreaterThanOrEqual(4.5);
    // Every colour in the face and accent shading: plain tokens and color-mix() of two tokens.
    const block = css.slice(css.indexOf("/* The climb (src/site/components/climb.tsx)"), css.indexOf("/* List rows:"));
    const faceRules = [...block.matchAll(/([^{}]*\.climb-(?:skin|accent)[^{}]*)\{([^}]*)\}/g)].map((m) => m[2]!);
    const colours = faceRules.flatMap((body) => [
      ...[...body.matchAll(/color-mix\(in srgb, var\(--color-([a-z0-9-]+)\) (\d+)%, var\(--color-([a-z0-9-]+)\)\)/g)].map((m) => mix(token(m[1]!), Number(m[2]), token(m[3]!))),
      ...[...body.replace(/color-mix\(in srgb, var\([^)]*\) \d+%, var\([^)]*\)\)/g, "").matchAll(/var\(--color-([a-z0-9-]+)\)/g)].map((m) => token(m[1]!)),
    ]);
    expect(colours.length).toBeGreaterThan(15);
    const ratios = colours.map((c) => contrast(token(CLIMB_FACES.number), c));
    // The lightest (top) and the darkest (far sides of column 4) are both in the list.
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  });

  it("the climb's list rows are at least 4.5:1 active and inactive, on the page", () => {
    for (const t of Object.values(CLIMB_ROW_TOKENS)) expect(contrast(token(t), token("canvas")), t).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain("color-mix(in srgb, var(--color-ink) calc(var(--climb-row-ink, 1) * 100%), var(--color-muted))");
  });

  it("the journey's text is at least 4.5:1 on its plates, full and dimmed, and the chip numbers on every chip fill", () => {
    const t = JOURNEY_TOKENS;
    const block = css.slice(css.indexOf("/* The journey (src/site/components/journey.tsx)"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
    // The tokens are the ones the CSS uses.
    expect(block).toMatch(/\.journey-title \{\s*color: color-mix\(in srgb, var\(--color-ink\) calc\(var\(--journey-ink, 1\) \* 100%\), var\(--color-muted\)\);/);
    expect(block).toMatch(/\.journey-body \{[^}]*color: var\(--color-muted\);/);
    expect(block).toMatch(/\.journey-caption \{\s*color: var\(--color-ink\);/);
    expect(block).toMatch(/\[data-journey-layout="scene"\] \.journey-caption \{[^}]*background: var\(--color-canvas\);/);
    expect(block).toMatch(/\[data-journey-layout="scene"\] \.journey-plate-bg \{[^}]*background: var\(--color-canvas\);/);
    expect(block).toMatch(/\.journey-chip \{[^}]*color: var\(--color-ink\);/);
    expect(block).toMatch(/\.journey-chip-lime \{[^}]*background: var\(--color-accent\);/);
    expect([t.title, t.titlePassed, t.body, t.caption, t.number, t.plate, t.chipReached]).toEqual(["ink", "muted", "muted", "ink", "ink", "canvas", "accent"]);
    // Behind a plate: the section (canvas) or the shaded ground, which never goes darker than subtle.
    const ground = [token("canvas"), token("subtle")];
    // A passed card's plate is at DIMMED over the ground; its title is anywhere between ink and muted.
    const plates = [token(t.plate), ...ground.map((g) => mix(token(t.plate), DIMMED * 100, g))];
    const texts = [t.title, t.titlePassed, t.body, t.caption].map(token);
    for (let p = 0; p <= 100; p += 10) texts.push(mix(token("ink"), p, token("muted")));
    for (const bg of plates) for (const fg of texts) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    // Chip numbers: on the chip's own fill (the plate), on lime, and on lime dimmed over a plate.
    const chips = [...plates, token(t.chipReached), ...plates.map((p) => mix(token(t.chipReached), DIMMED * 100, p))];
    for (const bg of chips) expect(contrast(token(t.number), bg), `number on ${bg}`).toBeGreaterThanOrEqual(4.5);
    // The ground's shading mixes no ink: subtle fading to the section.
    expect(block).toMatch(/\[data-journey-shaded\] \.journey-ground-plane \{\s*background: radial-gradient\(ellipse 50% 50% at 50% 50%, var\(--color-subtle\), transparent 80%\);/);
  });

  it("the accent is unchanged", () => {
    expect(token("accent")).toBe("#b9ff5a");
  });
});
