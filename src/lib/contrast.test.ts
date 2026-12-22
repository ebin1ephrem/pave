import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the colour tokens from src/index.css and checks the WCAG 2.2 AA contrast of each pair the
// site relies on: 4.5:1 for text (1.4.3), 3:1 for form-control borders (1.4.11).
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");

function token(name: string): string {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  if (!m?.[1]) throw new Error(`--color-${name} not found as a 6-digit hex in src/index.css`);
  return m[1].toLowerCase();
}

function channels(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function luminance(hex: string): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(hex).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
}

/** `color` at `alpha` over `bg`, as a solid hex (Tailwind's bg-warn/5 over a white card). */
function over(color: string, alpha: number, bg: string): string {
  const c = channels(color);
  const b = channels(bg);
  return `#${c.map((v, i) => Math.round(v * alpha + (b[i] ?? 0) * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
}

const canvas = token("canvas");
const subtle = token("subtle");
const ink = token("ink");

const PAIRS: [label: string, fg: string, bg: string, min: number][] = [
  ["muted on canvas", token("muted"), canvas, 4.5],
  ["muted on subtle", token("muted"), subtle, 4.5],
  ["faint on canvas", token("faint"), canvas, 4.5],
  ["faint on subtle", token("faint"), subtle, 4.5],
  ["on-dark-faint on ink", token("on-dark-faint"), ink, 4.5],
  ["on-dark-muted on ink", token("on-dark-muted"), ink, 4.5],
  ["warn on canvas", token("warn"), canvas, 4.5],
  ["warn on subtle", token("warn"), subtle, 4.5],
  ["warn on its 5% tint", token("warn"), over(token("warn"), 0.05, canvas), 4.5],
  ["white text on warn", canvas, token("warn"), 4.5],
  ["control border on canvas", token("control"), canvas, 3],
  ["control border on subtle", token("control"), subtle, 3],
];

describe("colour tokens meet WCAG 2.2 AA contrast", () => {
  it.each(PAIRS)("%s", (_label, fg, bg, min) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
  });

  it("keeps the hierarchy: muted is darker than faint", () => {
    expect(luminance(token("muted"))).toBeLessThan(luminance(token("faint")));
  });
});
