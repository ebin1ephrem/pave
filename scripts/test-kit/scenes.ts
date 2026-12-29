import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { expect } from "vitest";

/** What the tests of the four scene pages share: the sources, the styles, and the rules every scene keeps. */
export const SRC = join(__dirname, "..", "..", "src");
export const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const rel = (p: string) => relative(SRC, p).replaceAll("\\", "/");
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

/** One scene's part of page-scenes.css, without its comments. */
export function sceneCss(name: string): string {
  const css = read("site", "page-scenes.css");
  const from = css.indexOf(`/* ${name} (src/`);
  expect(from, name).toBeGreaterThan(-1);
  const next = css.slice(from + 4).search(/\n\/\* [\w' ]+ \(src\/[^)]*\) -+/);
  return strip(next < 0 ? css.slice(from) : css.slice(from, from + 4 + next));
}

function importsOf(file: string): string[] {
  return [...strip(readFileSync(file, "utf8")).replace(/^\s*\/\/.*$/gm, "").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)].flatMap(([, s]) => {
    if (!s!.startsWith(".") && !s!.startsWith("@/")) return [];
    const base = s!.startsWith("@/") ? join(SRC, s!.slice(2)) : resolve(dirname(file), s!);
    return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].filter((c) => existsSync(c) && statSync(c).isFile()).slice(0, 1);
  });
}
/** Every file reached from these through static imports, as paths under src/. */
export function reachedFrom(...starts: string[]): string[] {
  const seen = new Set<string>();
  const stack = starts.map((s) => join(SRC, s));
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (/\.tsx?$/.test(f)) stack.push(...importsOf(f));
  }
  return [...seen].map(rel);
}
/** The app: every source file outside the public site but the two that hold the router. */
export function appFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return rel(p) === "site" ? [] : appFiles(p);
    return /\.tsx?$/.test(n) && !/\.test\./.test(n) && !["App.tsx", "main.tsx"].includes(rel(p)) ? [rel(p)] : [];
  });
}

/** The rules of every scene: colours from the tokens, no pointer, no loop, nothing stored, out of the app. */
export function keepsTheRules(files: string[], css: string) {
  for (const f of files) {
    const text = read(f);
    expect(text, f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(text, f).not.toMatch(/pointer(move|over|enter)|mouse|(client|page|screen|offset)[XY]\b|scroll(Y|X|Top|Left)\b|requestAnimationFrame|setInterval|setTimeout/);
    expect(text, f).not.toMatch(/fetch\(|sendBeacon|localStorage|sessionStorage|cookie|console\./);
  }
  expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|infinite/i);
  // Lime is a fill, a line or a light, never the colour of text.
  expect(css).not.toMatch(/(?<![-\w])color:\s*var\(--color-accent\)/);
  const app = reachedFrom(...appFiles());
  for (const f of files) expect(app, f).not.toContain(f);
}
