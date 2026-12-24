import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { P_BEATS, P_LINE_MAX, beatSection, beatsFor } from "./beats";
import { PCharacter, P_SHADED, P_SHADING, type PRig } from "./p-character";
import { pShown, P_WIDE_QUERY } from "./p-guide";
import { P_ORIGINS, P_PLAYED_MAX, addBlink, addHop, addPose, addStory, addTalk, addWalk, addWave, mouthVars, playedMoves, poseVars, setRig, talkShape, type PTimeline } from "./p-motion";
import { P_MARGIN, lookAt, overlaps, placeP, type Rect } from "./p-place";
import { FRIENDLY, NEUTRAL, P_LOOKS, P_POSES, posed } from "./p-poses";
import PStage, { POSE_FOR_SIDE, P_SIZE } from "./p-stage";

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
    expect(Object.keys(P_POSES).sort()).toEqual(["happy", "lean-in", "neutral", "point-left", "point-right", "point-up", "proud", "surprised", "thinking", "wave"].sort());
    for (const pose of Object.values(P_POSES)) expect(Object.keys(pose).sort()).toEqual(Object.keys(NEUTRAL).sort());
    expect(posed("thinking", "up-left")).toMatchObject({ lookX: P_LOOKS["up-left"].x, lookY: P_LOOKS["up-left"].y, browTilt: -6 });
    for (const look of Object.values(P_LOOKS)) {
      expect(Math.abs(look.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(look.y)).toBeLessThanOrEqual(8);
    }
  });

  it("always looks friendly: closed mouths smile and never frown; only surprised opens its mouth", () => {
    expect(FRIENDLY).toEqual({ smile: 0.7, browTilt: 0 });
    for (const [name, pose] of Object.entries(P_POSES)) {
      const open = mouthVars(pose.mouth, pose.smile).mouthOpen.opacity === 1;
      expect(open, name).toBe(name === "surprised");
      if (!open) {
        expect(pose.smile, name).toBeGreaterThanOrEqual(FRIENDLY.smile);
        expect(pose.browTilt, name).toBeLessThanOrEqual(FRIENDLY.browTilt);
      }
    }
    expect(NEUTRAL.smile).toBe(0.9);
    expect(P_POSES.thinking).toMatchObject({ smile: 0.7, brow: 4, browTilt: -6, lookX: P_LOOKS["up-left"].x, lookY: P_LOOKS["up-left"].y });
    // point-left mirrors point-right.
    const [l, r] = [P_POSES["point-left"], P_POSES["point-right"]];
    expect([l.armL, l.lean, l.lookX, l.smile]).toEqual([-r.armR, -r.lean, -r.lookX, r.smile]);
  });

  it("keeps every played move within 400ms", () => {
    expect(P_PLAYED_MAX).toBe(0.4);
    for (const [move, seconds] of Object.entries(playedMoves())) expect(seconds, move).toBeLessThanOrEqual(P_PLAYED_MAX + 1e-9);
    const { calls, tl } = recorder();
    addBlink(tl, rig, 0);
    addPose(tl, rig, NEUTRAL, 0);
    addHop(tl, rig, 0);
    addWave(tl, rig, 0);
    for (const { at, vars } of calls) expect((at ?? 0) + Number(vars.duration ?? 0)).toBeLessThanOrEqual(P_PLAYED_MAX + 1e-9);
    // The stage plays all four from 0 on arrival.
    expect(read(P_DIR, "p-stage.tsx")).toMatch(/addBlink\(tl, rig, 0, planned\.pose\);\s*addPose\(tl, rig, planned\.pose, 0\);\s*addHop\(tl, rig, 0, planned\.pose\);\s*if \(beat\.wave\) addWave\(tl, rig, 0, planned\.pose\);/);
  });

  it("walks on a scrubbed timeline: steps alternate the feet, it leans into the direction and ends standing", () => {
    const { calls, tl } = recorder();
    const targets: unknown[] = [];
    const record = tl.to as unknown as (target: unknown, vars: Record<string, unknown>, at?: number) => unknown;
    const spy = { to: (target: unknown, vars: Record<string, unknown>, at?: number) => (targets.push(target), record(target, vars, at), spy) } as unknown as PTimeline;
    addWalk(spy, rig, 100, 400, -200, 50, P_POSES["point-left"]);
    const feet = targets.filter((t) => (t as { part?: string }).part === "footL" || (t as { part?: string }).part === "footR").map((t) => (t as { part: string }).part);
    expect(feet.length).toBeGreaterThanOrEqual(4);
    expect(feet.filter((_, i) => i % 2 === 0)).toEqual(feet.filter((_, i) => i % 2 === 0).map((_, i) => (i % 2 === 0 ? "footL" : "footR")));
    expect(calls[0]!.vars.rotation).toBe(-6); // leaning left, the way it walks
    for (const { at, vars } of calls) expect((at ?? 0) + Number(vars.duration)).toBeLessThanOrEqual(500 + 1e-6);
    const last = calls.slice(-3).map((c) => c.vars.rotation);
    expect(last).toEqual([P_POSES["point-left"].lean, P_POSES["point-left"].armL, P_POSES["point-left"].armR]);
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
      addWalk(tl, rig, 0, 300, 120, -40, pose);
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
    expect(mouthVars(0, 0.9)).toEqual({ mouthOpen: { opacity: 0, scaleY: 0.35 }, smile: { opacity: 1, scaleY: 0.9 }, flat: { opacity: 0 } });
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
    // Every beat has an anchor and a side, found inside its marked section.
    for (const beat of P_BEATS) {
      expect(beat.anchor, beat.id).toMatch(/\S/);
      expect(["left", "right", "top"]).toContain(beat.side);
      expect(beatSection(beat)).toBe(`[data-p-beat="${beat.id}"]`);
    }
    const home = read(SRC, "site", "pages", "home.tsx");
    expect([...home.matchAll(/data-p-beat="(\w+)"/g)].map((m) => m[1])).toEqual(["hero", "climb", "problem"]);
    expect(read(P_DIR, "beats.ts")).not.toMatch(/\+ div \+ section|#main header/);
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

describe("where P stands", () => {
  const viewport = { width: 1280, height: 800 };
  const bubble = { width: 220, height: 90 };
  const place = (anchor: Rect, side: "left" | "right" | "top", avoid: Rect[] = []) => placeP({ anchor, side, avoid: [anchor, ...avoid], viewport, p: P_SIZE, bubble });
  const body = (s: { x: number; y: number }): Rect => ({ left: s.x, top: s.y, width: P_SIZE.width, height: P_SIZE.height - 7 });

  it("stands beside the anchor on the side asked for, with the bubble where there is room", () => {
    const anchor = { left: 600, top: 300, width: 300, height: 200 };
    expect(place(anchor, "right")).toEqual({ x: 912, y: 300, side: "right", bubble: "right" });
    expect(place(anchor, "left")).toMatchObject({ x: 600 - 12 - 84, y: 300, side: "left" });
  });

  it("takes the other side when the first has no room, and stands on a top edge with its feet on the border", () => {
    const wide = { left: 40, top: 400, width: 1200, height: 200 };
    const spot = place(wide, "left")!;
    expect(spot.side).toBe("top");
    expect(spot.y + P_SIZE.height - 7).toBe(400);
    expect(place({ left: 30, top: 300, width: 400, height: 100 }, "left")!.side).toBe("right");
  });

  it("never covers a box to avoid, stays 16px inside the screen, and gives up when nothing fits", () => {
    const anchor = { left: 76, top: 140, width: 380, height: 515 };
    const scene = { left: 520, top: 77, width: 690, height: 646 };
    const header = { left: 0, top: 0, width: 1280, height: 80 };
    const spot = place(anchor, "left", [scene, header])!;
    expect(spot.side).toBe("below");
    for (const box of [anchor, scene, header]) expect(overlaps(body(spot), box)).toBe(false);
    expect(spot.y + P_SIZE.height).toBeLessThanOrEqual(viewport.height - P_MARGIN);
    // A screen filled with boxes: nowhere to stand.
    expect(place({ left: 16, top: 16, width: 1248, height: 768 }, "left", [{ left: 0, top: 0, width: 1280, height: 800 }])).toBeNull();
  });

  it("looks at the anchor and points at it from the side it stands on", () => {
    expect(lookAt({ x: 100, y: 300 }, P_SIZE, { left: 600, top: 300, width: 100, height: 100 }).x).toBe(6);
    expect(lookAt({ x: 900, y: 300 }, P_SIZE, { left: 100, top: 300, width: 100, height: 100 }).x).toBe(-6);
    expect(POSE_FOR_SIDE).toEqual({ left: "point-right", right: "point-left", top: "happy", below: "point-up" });
  });

  it("reads positions only from ScrollTrigger and the page's boxes, never the window's scroll", () => {
    const stage = read(P_DIR, "p-stage.tsx");
    expect(stage).toContain('ScrollTrigger.create({ trigger: section, start: "top top" })');
    expect(stage).toContain("const arrive = pin ? pin.start :");
    expect(stage).toContain('ScrollTrigger.addEventListener("refresh", build);');
    expect(stage).toContain('ScrollTrigger.removeEventListener("refresh", build);');
    expect(stage).toContain("ScrollTrigger.create({ start: 0, end: Math.max(walk.duration(), 1), scrub: true, animation: walk })");
    expect(stage).not.toMatch(/scrollY|pageYOffset|scrollTop/);
  });
});

describe("P on the page", () => {
  const stage = renderToStaticMarkup(createElement(PStage, { beats: beatsFor("/"), onHide: () => undefined }));

  it("shows a real, named Hide button outside the hidden bubble text, and starts hidden until set up", () => {
    expect(stage).toMatch(/<p aria-hidden="true"[^>]*><span[^>]*><\/span><span[^>]*><\/span><\/p><button type="button" class="[^"]*">Hide P<\/button>/);
    expect(stage.match(/<button/g)).toHaveLength(1);
    expect(stage).toMatch(/^<div data-p-guide="" data-p-bubble="left" class="[^"]*\binvisible\b[^"]*" style="width:84px;height:120px;opacity:0">/);
    expect(stage).toContain("fixed top-0 left-0 z-40");
    // The bubble flips to P's right, tail and all, when the left has no room.
    expect(stage).toContain("group-data-[p-bubble=right]:left-[calc(100%+8px)]");
    expect(stage).toContain("group-data-[p-bubble=right]:-left-[8px]");
    expect(read(P_DIR, "p-stage.tsx")).toContain("outer.dataset.pBubble = planned.spot.bubble;");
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
