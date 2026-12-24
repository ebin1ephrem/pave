import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { P_BEATS, P_LINE_MAX, beatsFor } from "./beats";
import { PCharacter, P_SHADED, P_SHADING, type PRig } from "./p-character";
import { pShown, P_WIDE_QUERY } from "./p-guide";
import { P_ORIGINS, addBlink, addHop, addPose, addStory, addTalk, addWave, mouthVars, poseVars, setRig, talkShape, type PTimeline } from "./p-motion";
import { NEUTRAL, P_LOOKS, P_POSES, posed } from "./p-poses";
import PStage from "./p-stage";

const ROOT = join(__dirname, "..", "..", "..");
const SRC = join(ROOT, "src");
const P_DIR = join(SRC, "site", "p");
const read = (...path: string[]) => readFileSync(join(...path), "utf8");
const rel = (p: string) => relative(ROOT, p).split(sep).join("/");
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}
const pFiles = sources(P_DIR).map((p) => ({ path: rel(p), text: readFileSync(p, "utf8") }));

/** A stand-in for GSAP that records every tween's and set's variables. */
function recorder() {
  const calls: { kind: string; vars: Record<string, unknown>; at?: number }[] = [];
  const tl = {
    to: (_target: unknown, vars: Record<string, unknown>, at?: number) => {
      calls.push({ kind: "to", vars, at });
      return tl;
    },
  } as unknown as PTimeline;
  const gsap = { set: (_target: unknown, vars: Record<string, unknown>) => calls.push({ kind: "set", vars }) } as never;
  return { calls, tl, gsap };
}
const rig = new Proxy({}, { get: (_t, key) => (key === "pupils" || key === "lids" ? [{}, {}] : { part: key }) }) as PRig;

describe("P, the character", () => {
  const shaded = renderToStaticMarkup(createElement(PCharacter, { shaded: true }));
  const flat = renderToStaticMarkup(createElement(PCharacter, { shaded: false }));

  it("renders as a decorative, hidden SVG with a hook on every moving part", () => {
    expect(shaded).toMatch(/^<svg aria-hidden="true" focusable="false"/);
    for (const part of ["body", "ground", "armL", "armR", "browL", "browR", "smile", "flat", "mouthOpen"]) {
      expect(shaded.match(new RegExp(`data-p-part="${part}"`, "g")), part).toHaveLength(1);
    }
    expect(shaded.match(/data-p-part="pupil"/g)).toHaveLength(2);
    expect(shaded.match(/data-p-part="lid"/g)).toHaveLength(2);
    // No CSS animation and no text in the drawing.
    expect(shaded).not.toMatch(/animation|transition|<text/);
    expect(read(P_DIR, "p-character.tsx").replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{\/\*[\s\S]*?\*\/\}/gm, "")).not.toMatch(/animation|transition|@keyframes/);
  });

  it("uses tokens only, and keeps all depth in one switchable block (P_SHADED)", () => {
    expect(P_SHADED).toBe(true);
    const src = read(P_DIR, "p-character.tsx");
    expect(src).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    const colours = (html: string) => [...html.matchAll(/(?:fill|stroke|stop-color):\s*([^;"]+)/g)].map((m) => m[1]!.trim());
    for (const c of colours(shaded)) expect(c).toMatch(/^(none|var\(--color-[a-z0-9-]+\)|url\(#pave-p-[a-z]+\)|color-mix\(in srgb, var\(--color-[a-z0-9-]+\) \d+%, (transparent|var\(--color-[a-z0-9-]+\))\))$/);
    // Flat: no gradients, rim, sheen or ground shadow.
    expect(flat).not.toMatch(/Gradient|url\(#pave-p-(body|rim|face|under|ground|hand)\)/);
    for (const c of colours(flat)) expect(c).not.toMatch(/^url/);
    expect(flat).toContain('data-p-part="ground" cx="200" cy="396" rx="95" ry="14" style="fill:none"');
    expect(shaded.match(/<(linear|radial)Gradient/g)).toHaveLength(Object.keys(P_SHADING.gradients).length);
    // The only accent is the lime of the hands and the tongue.
    expect(src.match(/accent/g)!.length).toBeGreaterThan(0);
  });
});

describe("P's poses and moves", () => {
  it("has the presets, each a full pose", () => {
    expect(Object.keys(P_POSES).sort()).toEqual(["happy", "lean-in", "neutral", "point-right", "point-up", "proud", "surprised", "thinking", "wave"].sort());
    for (const pose of Object.values(P_POSES)) expect(Object.keys(pose).sort()).toEqual(Object.keys(NEUTRAL).sort());
    expect(posed("thinking", "up-left")).toMatchObject({ lookX: P_LOOKS["up-left"].x, lookY: P_LOOKS["up-left"].y, browTilt: 10 });
    for (const look of Object.values(P_LOOKS)) {
      expect(Math.abs(look.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(look.y)).toBeLessThanOrEqual(8);
    }
  });

  it("animates only transforms and opacity", () => {
    const allowed = new Set(["x", "y", "rotation", "scaleX", "scaleY", "opacity", "duration", "ease", "overwrite", "svgOrigin", "transformOrigin"]);
    const { calls, tl, gsap } = recorder();
    setRig(gsap, rig);
    for (const pose of Object.values(P_POSES)) {
      addPose(tl, rig, pose, 0);
      addBlink(tl, rig, 0, pose);
      addHop(tl, rig, 0, pose);
      addWave(tl, rig, 0, pose);
      addTalk(tl, rig, "Nine stages in three groups.", 0, 1, pose);
    }
    addStory(tl, rig, [{ at: 0, duration: 2, pose: P_POSES.happy, say: "Hello there." }]);
    expect(calls.length).toBeGreaterThan(100);
    for (const { vars } of calls) for (const key of Object.keys(vars)) expect(allowed, key).toContain(key);
    for (const origins of Object.values(P_ORIGINS)) for (const key of Object.keys(origins)) expect(["svgOrigin", "transformOrigin"]).toContain(key);
    // And the stage's own tweens: the fade in, the bubble crossfade and the eyes.
    const stage = read(P_DIR, "p-stage.tsx");
    const keys = [...stage.matchAll(/gsap\.(?:to|set|from|fromTo)\([^{]*\{([^}]*)\}/g)].flatMap((m) => [...m[1]!.matchAll(/(\w+)\s*:/g)].map((k) => k[1]!));
    expect(keys.length).toBeGreaterThan(8);
    for (const key of keys) expect(allowed, key).toContain(key);
  });

  it("maps a pose to the drawing as the concept did", () => {
    const v = poseVars({ ...NEUTRAL, hop: 30, lean: 4, armR: -95, lookX: 6, brow: 3, browTilt: 5 });
    expect(v.body).toEqual({ x: 0, y: -30, rotation: 4, scaleX: 1, scaleY: 1 });
    expect(v.ground.scaleX).toBeCloseTo(1 - 30 / 140, 6);
    expect(v.ground.opacity).toBeCloseTo(1 - 30 / 110, 6);
    expect(v.armR).toEqual({ rotation: -95 });
    expect(v.browL).toEqual({ y: -3, rotation: -5 });
    expect(v.browR).toEqual({ y: -3, rotation: 5 });
    expect(mouthVars(0, 0.8)).toEqual({ mouthOpen: { opacity: 0, scaleY: 0.35 }, smile: { opacity: 1, scaleY: 0.8 }, flat: { opacity: 0 } });
    expect(mouthVars(0.8, 0.2).mouthOpen).toEqual({ opacity: 1, scaleY: 0.35 + 0.8 * 1.15 });
    expect(mouthVars(0, 0.1)).toMatchObject({ smile: { opacity: 0 }, flat: { opacity: 1 } });
  });

  it("talks one word at a time, closing between words and at the end", () => {
    const shape = talkShape("Hi, I'm P. Scroll, and I'll show you around.");
    expect(shape).toHaveLength(9);
    for (let i = 0; i < shape.length; i++) {
      expect(shape[i]!.close).toBeGreaterThan(shape[i]!.open);
      if (i) expect(shape[i]!.open).toBeGreaterThanOrEqual(shape[i - 1]!.close);
    }
    expect(shape.at(-1)!.close).toBeLessThan(1);
    const { calls, tl } = recorder();
    addTalk(tl, rig, "Sound familiar?", 0, 1, NEUTRAL);
    const last = calls.filter((c) => c.at === 1);
    expect(last.map((c) => c.vars.opacity)).toEqual([0, 1, 0]); // closed: no open mouth, the smile, no flat line
  });
});

describe("P's beats", () => {
  it("has tonight's three beats on the home page, in order", () => {
    expect(P_BEATS.map((b) => b.id)).toEqual(["hero", "climb", "problem"]);
    expect(beatsFor("/")).toHaveLength(3);
    expect(beatsFor("/pricing")).toHaveLength(0);
    expect(P_BEATS.map((b) => b.line)).toEqual([
      "Hi, I'm P. Scroll, and I'll show you around.",
      "Nine stages in three groups. Watch the ball climb.",
      "Sound familiar?",
    ]);
  });

  it("keeps every line short, plain and within the stage-wording rules", () => {
    for (const { line } of P_BEATS) {
      expect(line.length).toBeLessThanOrEqual(P_LINE_MAX);
      const rest = line.replace(/\bnine stages\b/i, "").replace(/\b(Explore|Validate|Scale)\b/g, "");
      expect(rest, line).not.toMatch(/\bstages?\b|\blevels?\b|\b[1-9]\b|\b(one|two|three|four|five|six|seven|eight|nine) to\b/i);
    }
  });

  it("says only the lines in beats.ts: no line is written anywhere else in P", () => {
    for (const { line } of P_BEATS) {
      expect(pFiles.filter((f) => f.text.includes(line)).map((f) => f.path)).toEqual(["src/site/p/beats.ts"]);
    }
    // The stage writes the bubble from the beat, never from its own text.
    expect(read(P_DIR, "p-stage.tsx")).toContain("next.textContent = beat.line;");
  });
});

describe("P on the page", () => {
  const stage = renderToStaticMarkup(createElement(PStage, { beats: beatsFor("/"), onHide: () => undefined }));

  it("shows a real, named Hide button outside the hidden bubble text, and starts hidden until set up", () => {
    expect(stage).toMatch(/<p aria-hidden="true"[^>]*><span[^>]*><\/span><span[^>]*><\/span><\/p><button type="button" class="[^"]*">Hide P<\/button>/);
    expect(stage.match(/<button/g)).toHaveLength(1);
    expect(stage).toMatch(/^<div data-p-guide="" class="[^"]*\binvisible\b[^"]*" style="opacity:0">/);
    expect(stage).toContain("fixed right-6 bottom-20 z-40");
    expect(stage).toContain('<svg aria-hidden="true"');
    // In memory only.
    const guide = read(P_DIR, "p-guide.tsx");
    expect(guide).toContain("const [hidden, setHidden] = useState(false);");
    expect(guide).toContain("onHide={() => setHidden(true)}");
  });

  it("is shown only with motion, on a fine pointer, from 768px wide, on a page with beats, and not after Hide", () => {
    expect(P_WIDE_QUERY).toBe("(min-width: 768px)");
    expect(pShown({ motion: true, wide: true, beats: 3, hidden: false })).toBe(true);
    expect(pShown({ motion: false, wide: true, beats: 3, hidden: false })).toBe(false);
    expect(pShown({ motion: true, wide: false, beats: 3, hidden: false })).toBe(false);
    expect(pShown({ motion: true, wide: true, beats: 0, hidden: false })).toBe(false);
    expect(pShown({ motion: true, wide: true, beats: 3, hidden: true })).toBe(false);
    // useMotion with disableOnCoarse: off under reduced motion and on coarse pointers.
    expect(read(P_DIR, "p-guide.tsx")).toContain("useMotion({ disableOnCoarse: true })");
  });

  it("is mounted once in the public layout, and loads P's code and GSAP only lazily", () => {
    const layout = read(SRC, "site", "components", "site-layout.tsx");
    expect(layout.match(/<PGuide \/>/g)).toHaveLength(1);
    expect(layout).toContain('import { PGuide } from "@/site/p/p-guide";');
    const guide = read(P_DIR, "p-guide.tsx");
    expect(guide).toContain('const PStage = lazy(() => import("./p-stage"));');
    // Only types come from P's own modules, so nothing of P but this file is in the layout's chunk.
    expect(guide).not.toMatch(/^import (?!type\b)[^;]*from "\.\/(p-stage|p-motion|p-character|p-poses)";/m);
    for (const { path, text } of pFiles) {
      expect(text, path).not.toMatch(/from "gsap|import\("gsap/);
      expect(text, path).not.toMatch(/^import [^;(]*from "@\/site\/motion\/gsap-bundle"/m);
    }
    expect(read(P_DIR, "p-motion.ts")).toMatch(/^import type \{ GsapModules \} from "@\/site\/motion\/gsap-loader";/m);
  });

  it("is never imported from outside src/site", () => {
    const outside = sources(SRC).filter((p) => !rel(p).startsWith("src/site/"));
    expect(outside.length).toBeGreaterThan(50);
    expect(outside.filter((p) => /@\/site\/p\b|site\/p\//.test(readFileSync(p, "utf8"))).map(rel)).toEqual([]);
  });

  it("steps aside for the cookie notice and stays out of print", () => {
    const css = read(SRC, "index.css");
    expect(css).toMatch(/html\[data-cookie-notice="open"\] \.p-guide \{\s*visibility: hidden;/);
    expect(stage).toContain("print:hidden");
  });
});
