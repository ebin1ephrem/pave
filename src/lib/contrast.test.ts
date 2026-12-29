import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIMB_FACES, CLIMB_ROW_TOKENS } from "@/site/components/climb";
import { ROADMAP_TOKENS } from "@/site/components/roadmap";

// Contrast floors for the text and control colours (WCAG 2.2 AA), read from the tokens in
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

const source = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("the lime", () => {
  it("is written once for the screen (the token) and once for the PDFs (their own constant), and the two are the same", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return files(p);
        return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [p] : [];
      });
    const root = join(process.cwd(), "src");
    const written = files(root).flatMap((p) => (readFileSync(p, "utf8").match(/#b9ff5a|185\s*,\s*255\s*,\s*90/gi) ?? []).map(() => relative(root, p).replaceAll("\\", "/")));
    // The development-only style guide prints the value beside its swatch.
    expect(written.sort()).toEqual(["index.css", "pages/styleguide.tsx", "reports/pdf.ts"]);
    expect(source("reports/pdf.ts").match(/^ {2}accent: "(#[0-9a-f]{6})",$/m)![1]).toBe(token("accent"));
  });

  it("is never the only sign on a light surface: the Scale bar, the form's progress and the cursor's ring have an ink edge", () => {
    // Why: on its own it is far below 3:1 there.
    for (const bg of LIGHT) expect(contrast(token("accent"), token(bg))).toBeLessThan(3);
    expect(source("pages/founder/overview.tsx")).toContain('Scale: "bg-accent ring-1 ring-ink ring-inset"');
    expect(source("site/components/footer-question.tsx")).toContain("footer-progress-fill h-full rounded-full bg-accent ring-1 ring-ink ring-inset");
    expect(source("site/custom-cursor.css")).toContain("--cursor-ring-edge: 0 0 0 1px var(--color-ink);");
    // The edge against what it stands on, the unfilled part of a bar, and the lime inside it.
    for (const bg of [...LIGHT, "line", "accent"]) expect(contrast(token("ink"), token(bg)), `ink on ${bg}`).toBeGreaterThanOrEqual(3);
    // On dark surfaces the cursor's lime itself shows.
    for (const bg of DARK) expect(contrast(token("accent"), token(bg))).toBeGreaterThanOrEqual(3);
  });
});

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

  it("the caution colour is at least 4.5:1 as text on every light surface and on its own 5% tint, and under white text", () => {
    for (const bg of LIGHT) expect(contrast(token("warn"), token(bg)), `warn on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("warn"), mix(token("warn"), 5, token("canvas")))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("canvas"), token("warn"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the hierarchy: muted is darker than faint", () => {
    expect(luminance(token("muted"))).toBeLessThan(luminance(token("faint")));
  });

  it("placeholders use faint, which meets 4.5:1 on a field's white fill", () => {
    expect(css).toMatch(/\.field::placeholder \{\s*color: var\(--color-faint\);/);
    expect(contrast(token("faint"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("field and switch borders are at least 3:1 on every light surface", () => {
    expect(css).toMatch(/\.field \{[^}]*border: 1px solid var\(--color-control\);/);
    for (const bg of LIGHT) expect(contrast(token("control"), token(bg)), `control on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it("the home page is white throughout: no grey section, and its text tokens hold on white", () => {
    const home = readFileSync(join(__dirname, "..", "site", "pages", "home.tsx"), "utf8");
    expect(home).not.toMatch(/tone=/);
    for (const name of ["ink", "muted", "faint"]) expect(contrast(token(name), token("canvas")), name).toBeGreaterThanOrEqual(4.5);
  });

  it("a disabled field still looks disabled: lighter border, subtle fill, muted text", () => {
    const disabled = css.match(/\.field:disabled \{([^}]*)\}/)?.[1] ?? "";
    expect(disabled).toContain("border-color: var(--color-line);");
    expect(disabled).toContain("background: var(--color-subtle);");
    expect(disabled).toContain("color: var(--color-muted);");
    expect(token("line")).not.toBe(token("control"));
    expect(token("muted")).not.toBe(token("ink"));
  });

  it("no scope overrides the text or control tokens with a lower value", () => {
    const outside = css.replace(theme, "");
    expect(outside).not.toMatch(/--color-(muted|faint|on-dark-faint|on-dark-muted|control):/);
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

  it("the roadmap's text is at least 4.5:1 on the section, the chip numbers on their lime fill, and the model's names (soft ink, no knockout) on the canvas", () => {
    const t = ROADMAP_TOKENS;
    const block = css.slice(css.indexOf("/* The roadmap (src/site/components/roadmap.tsx)"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
    // The tokens are the ones the CSS uses. The text sits on the section itself, never on the drawing.
    expect(block).toMatch(/\.roadmap-title \{\s*color: var\(--color-ink\);/);
    expect(block).toMatch(/\.roadmap-copy \{[^}]*color: var\(--color-muted\);/);
    expect(block).toMatch(/\.roadmap-caption \{\s*color: var\(--color-ink\);/);
    expect(block).toMatch(/\.roadmap-item-title \{\s*color: var\(--color-ink\);/);
    expect(block).toMatch(/\.roadmap-item-copy \{[^}]*color: var\(--color-muted\);/);
    expect(block).toMatch(/\.roadmap-chip \{[^}]*background: var\(--color-accent\);\s*color: var\(--color-ink\);/);
    // The names on the model: plain text in the soft ink, straight on the canvas (no knockout); the numerals ink on white.
    expect(block).toMatch(/\.rp-mark,\s*\.rp-tiername \{[^}]*color: var\(--color-ink-soft\);/);
    expect(block).not.toMatch(/text-stroke|paint-order/);
    expect(block).toMatch(/\.rp-numeral \{[^}]*color: var\(--color-ink\);/);
    // The profile's blocks: the counter muted, the name ink, the question ink at reduced emphasis; the chart's active name ink.
    expect(block).toMatch(/\.roadmap-counter \{[^}]*color: var\(--color-muted\);/);
    expect(block).toMatch(/\.roadmap-dimension \.roadmap-title,\s*\.roadmap-report \.roadmap-caption \{\s*color: var\(--color-ink\);/);
    expect(block).toMatch(/\.roadmap-dimension \.roadmap-copy,\s*\.roadmap-report \.roadmap-copy \{[^}]*color: var\(--color-muted-strong\);/);
    expect(block).toMatch(/\.roadmap-chart-names text \{\s*fill: var\(--color-ink\);/);
    expect(t).toEqual({ background: "canvas", title: "ink", body: "muted", caption: "ink", chip: "accent", number: "ink", label: "ink-soft", counter: "muted", question: "muted-strong" });
    for (const fg of [t.title, t.body, t.caption, t.counter, t.question]) expect(contrast(token(fg), token(t.background)), fg).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(t.number), token(t.chip))).toBeGreaterThanOrEqual(4.5);
    // The soft ink is a lighter ink (about 80%), still well over 4.5:1 on the canvas and the subtle tint.
    expect(contrast(token(t.label), token(t.background))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(t.label), token("subtle"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(t.label), token("canvas"))).toBeLessThan(contrast(token("ink"), token("canvas")));
  });

  it("the home footer's button: ink text on lime and its hover at least 4.5:1, its white edge and lime focus ring at least 3:1 on ink", () => {
    for (const fill of ["accent", "accent-hover"]) expect(contrast(token("ink"), token(fill)), fill).toBeGreaterThanOrEqual(4.5);
    for (const line of ["canvas", "accent"]) expect(contrast(token(line), token("ink")), line).toBeGreaterThanOrEqual(3);
  });

  it("the accent is unchanged", () => {
    expect(token("accent")).toBe("#b9ff5a");
  });
});
