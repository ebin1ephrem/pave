import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Home from "@/site/pages/home";
import { BUILD } from "@/site/motion/sector-motion";
import { SectorDrawing, type Sector } from "./sector-drawings";
import { BOARD_POSES, BULB, BULB_LOOK, CELLS, FILAMENT, HALL, holdsFilament } from "./sector-geometry";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const [block, bulbCss] = css.slice(css.indexOf("/* The sector cards (src/site/components/sector-cards.tsx)"), css.indexOf("/* The home page's ending (src/site/components/closing.tsx)")).split("/* The Accelerators' lightbulb:") as [string, string];
const page = renderToStaticMarkup(<MemoryRouter><Home /></MemoryRouter>);
const cards = [...page.matchAll(/<a [^>]*data-sector-card=""[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
const SECTORS: Sector[] = ["incubators", "accelerators", "universities", "government"];

describe("the sector cards", () => {
  it("keep their four titles and lines, word for word, each card one link, and nothing else to read", () => {
    expect(cards.map((c) => c.replace(/<[^>]+>/g, "|").split("|").filter(Boolean))).toEqual([
      ["Incubators", "A Benchmark for every incubatee and a record of what your support changed."],
      ["Accelerators", "Measurable movement within a fixed program window."],
      ["Universities", "One consistent way to assess spin-outs and student ventures."],
      ["Government and donor programs", "The same measure across many implementing partners."],
    ]);
    expect(cards.map((c) => c.match(/data-sector="(\w+)"/)![1])).toEqual(SECTORS);
    for (const c of cards) expect(c).toMatch(/<div aria-hidden="true" class="sector-art"/);
    expect(cards.join("")).not.toContain("lucide");
  });

  it("are held by CSS below the header only when pinned, about 80 by 62 percent of the window, the drawing changing sides", () => {
    expect(page).toContain('data-sectors-mode="still"');
    expect(block.match(/position: sticky/g)).toHaveLength(1);
    const pinned = block.slice(block.indexOf('[data-sectors-mode="pin"] .sector-card'));
    expect(pinned).toMatch(/position: sticky;\s*top: calc\(19svh \+ 20px\);\s*width: min\(80vw, 1540px\);\s*height: 62svh;/);
    // Clear of the floating header (74px) by 12px or more, and whole in the window.
    for (const vh of [700, 800, 910]) {
      expect(0.19 * vh + 20).toBeGreaterThanOrEqual(86);
      expect(0.81 * vh + 20).toBeLessThan(vh);
    }
    expect(block).toMatch(/\.sector-slot:nth-child\(even\) \.sector-words \{\s*order: 1;/);
    // The cards themselves never fade or slide in.
    expect(block).not.toMatch(/transition|animation|opacity/);
    expect(page.match(/data-reveal[^>]*>\s*<div class="sectors"/)).toBeNull();
  });

  it("uses tokens only, with the one marked glow", () => {
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(block.match(/gradient\(/g)).toHaveLength(1);
    expect(block).toMatch(/Approved exception: a very soft lime glow behind the drawing only \(pending Ebin\)\. \*\/\s*\.sector-glow \{/);
  });
});

describe("the drawings", () => {
  it("each have under 150 elements and are finished as they stand, without motion", () => {
    for (const sector of SECTORS.filter((s) => s !== "accelerators")) {
      const svg = renderToStaticMarkup(<SectorDrawing sector={sector} />);
      expect(svg.match(/<(?!\/)/g)!.length, sector).toBeLessThan(150);
      expect(svg, sector).not.toMatch(/opacity|transform|style=|NaN/);
    }
  });

  it("have the parts their stories need", () => {
    expect(CELLS).toHaveLength(7);
    expect(new Set(CELLS.filter((c) => c.order).map((c) => c.from.map((n) => n.toFixed(2)).join())).size).toBe(6);

    expect(BOARD_POSES.at(-1)!.top[3]![1]).toBeGreaterThan(BOARD_POSES[0]!.top[3]![1]);
    expect([HALL.steps.length, HALL.columns.length]).toEqual([3, 5]);
  });

  it("are finished exactly when the card is held: every tween ends by 1, and every part ends in its place", () => {
    for (const sector of SECTORS) {
      const svg = renderToStaticMarkup(<SectorDrawing sector={sector} />);
      const ends: number[] = [];
      const last = new Map<string, number>();
      const note = (target: unknown, to: Record<string, unknown>, at: number) => {
        ends.push(at + (to.duration as number));
        for (const key of ["x", "y", "rotation", "strokeDashoffset", "z", "rotationX", "--twist"]) if (key in to) last.set(`${(target as { id: string }[])[0]?.id ?? (target as { id: string }).id}.${key}`, to[key] as number);
        if ("opacity" in to) expect(to.opacity, sector).toBe(1);
      };
      const timeline = { fromTo: (t: unknown, _: object, to: Record<string, unknown>, at: number) => note(t, to, at), to: (t: unknown, to: Record<string, unknown>, at: number) => note(t, to, at) };
      const parts = (name: string) => Array.from({ length: svg.split(`data-part="${name}"`).length - 1 }, (_, i) => ({ id: `${name}${i}`, querySelector: (s: string) => ({ id: s }), querySelectorAll: (s: string) => [{ id: s }] }));
      BUILD[sector](timeline as never, parts as never);
      expect(Math.max(...ends), sector).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.max(...ends), sector).toBeGreaterThan(0.95);
      // The lightbulb's own turn ends at its camera's angle; everything else at 0.
      for (const [key, value] of last) expect(value, `${sector} ${key}`).toBe(key === "object0.rotation" ? BULB_LOOK.turn : 0);
    }
  });
});

describe("the Accelerators' lightbulb", () => {
  const html = renderToStaticMarkup(<SectorDrawing sector="accelerators" />);
  const rules = bulbCss.replace(/^[\s\S]*?\*\//, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const bodyOf = (selector: string) => rules.split("}").find((r) => r.split("{")[0]!.trim() === selector)?.split("{")[1] ?? "";

  it("is a stack of the roadmap's hexagonal prisms, at most 250 elements in all", () => {
    expect(html.match(/<(?!\/)/g)!.length).toBeLessThanOrEqual(250);
    expect(html.match(/class="rp-prism rp-solid"/g)).toHaveLength(BULB.length);
    expect(html.match(/rp-side-\d/g)).toHaveLength(6 * BULB.length);
    expect(html).not.toContain("NaN");
    expect(html.replace(/<[^>]+>/g, "")).toBe("");
  });

  it("has a bulb's outline: 3 to 4 narrow rings, a neck of 2, a dome of 7 to 9 that grows then shrinks, and a cap", () => {
    const of = (part: string) => BULB.filter((s) => s.part === part);
    expect([of("screw").length, of("neck").length, of("dome").length, of("cap").length]).toEqual([4, 2, 8, 1]);
    expect(BULB.map((s) => s.part)).toEqual(["screw", "neck", "dome", "cap"].flatMap((p) => of(p).map((s) => s.part)));
    const dome = of("dome").map((s) => s.r);
    const widest = dome.indexOf(Math.max(...dome));
    expect(widest).toBeGreaterThan(1);
    expect(widest).toBeLessThan(dome.length - 2);
    dome.slice(1).forEach((r, i) => expect(Math.sign(r - dome[i]!)).toBe(i < widest ? 1 : -1));
    expect(of("cap")[0]!.r).toBeLessThan(dome.at(-1)!);
    expect(Math.max(...of("screw").map((s) => s.r))).toBeLessThan(dome[widest]! / 2);
    // Each stands on the one below, never in it: no two faces cross.
    BULB.slice(1).forEach((s, i) => expect(s.z).toBeGreaterThan(BULB[i]!.z + BULB[i]!.h));
  });

  it("keeps the filament inside the glass, one piece to a slab", () => {
    const holding = BULB.filter(holdsFilament);
    expect(html.match(/class="rp-face bulb-wire"/g)).toHaveLength(holding.length);
    for (const s of holding) expect(s.part).not.toMatch(/screw|cap/);
    for (const [x, z] of FILAMENT) {
      const around = BULB.filter((s) => s.z <= z).at(-1)!;
      expect(Math.abs(x)).toBeLessThan(around.r * 0.866);
    }
  });

  it("takes every colour from a token, with no dark line anywhere", () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect([...new Set([...rules.matchAll(/var\((--color-[\w-]+)\)/g)].map((m) => m[1]))].sort()).toEqual(["--color-accent", "--color-canvas", "--color-ink"]);
    // An edge is white, see-through; a stroke is lime (the filament, the rim light) or none.
    expect(bodyOf(".bulb .rp-prism")).toMatch(/--rp-edge: color-mix\(in srgb, var\(--color-canvas\) [^;]*, transparent\);/);
    expect(bodyOf(".bulb .rp-side")).toMatch(/linear-gradient\(color-mix\(in srgb, var\(--color-canvas\) calc\(var\(--bulb-edge\) \* 1%\), transparent\) 0 0\) top \/ 100% 1px no-repeat/);
    const strokes = [...rules.matchAll(/(?:^|\s)(?:stroke|border[\w-]*|outline): ([^;]+);/g)].map((m) => m[1]!);
    expect(strokes).toHaveLength(3);
    for (const s of strokes) expect(s).toMatch(/^(none|var\(--color-accent\)|color-mix\(in srgb, var\(--color-accent\) [^#]*, transparent\))$/);
    // Ink is never more than about half of a face, and the face is see-through.
    expect(BULB_LOOK.shadeDark + BULB_LOOK.ring).toBeLessThan(60);
    expect(BULB_LOOK.shadeLit).toBeLessThan(BULB_LOOK.shadeDark);
    for (const alpha of [BULB_LOOK.top, BULB_LOOK.side]) expect(alpha).toBeLessThan(80);
  });

  it("has its whole look in BULB_LOOK, and every number of it is used", () => {
    const names = Object.keys(BULB_LOOK).map((n) => `--bulb-${n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
    for (const name of names) expect(html, name).toContain(`${name}:`);
    // Three more are the motion's alone, and one the markup's.
    const styled = names.filter((n) => !/-(turn-from|drop|tip|inset)$/.test(n));
    expect(new Set([...rules.matchAll(/var\((--bulb-[\w-]+)\)/g)].map((m) => m[1]))).toEqual(new Set(styled));
    const motion = read("site", "motion", "sector-motion.tsx");
    for (const n of ["turnFrom", "turn", "drop", "twist", "tip", "scale"]) expect(motion, n).toContain(`BULB_LOOK.${n}`);
    expect(BULB_LOOK).toMatchObject({ tilt: 24, turnFrom: 30, perspective: 1200 });
  });

  it("is never drawn flat by Safari: nothing round the model clips, filters or fades it, and only the object is will-change", () => {
    expect(rules).not.toMatch(/filter|blend|mask|clip|isolation|contain:/);
    expect(bodyOf(".sector-card:has(.bulb)")).toContain("overflow: visible;");
    // Nor does it fall flat where the card centres its drawing (a tablet held upright).
    expect(bodyOf('[data-sectors-mode="pin"] .sector-art:has(.bulb)')).toContain("align-self: stretch;");
    expect(rules).not.toMatch(/[^-]opacity:/);
    expect(rules.match(/will-change/g)).toHaveLength(1);
    expect(bodyOf(".bulb-object")).toContain("will-change: transform;");
    expect(rules).toMatch(/\.bulb-camera,\s*\.bulb-object,\s*\.bulb-place,\s*\.bulb-slab,\s*\.bulb \.rp-prism \{\s*-webkit-transform-style: preserve-3d;\s*transform-style: preserve-3d;\s*\}/);
    expect(bodyOf(".bulb .rp-side")).toContain("-webkit-backface-visibility: hidden;");
  });

  it("stands finished and lit without motion", () => {
    expect(bodyOf(".bulb-object")).toContain("transform: rotate(calc(var(--bulb-turn) * 1deg));");
    expect(bodyOf(".bulb-slab")).toMatch(/^\s*--twist: 0;\s*$/);
    expect(html).not.toMatch(/--twist:|opacity|visibility|transform/);
    expect(html.match(/data-part="light"/g)).toHaveLength(BULB.filter((s) => /dome|cap/.test(s.part)).length + BULB.filter(holdsFilament).length);
    expect(page).toContain('data-sectors-mode="still"');
  });

  it("is put together base first, each slab dropping and turning flat, and lit only when all are down", () => {
    type Values = Record<string, number>;
    const tweens: { id: string; from: Values & { z?: unknown }; to: Values; at: number }[] = [];
    const parts = (name: string) => Array.from({ length: html.split(`data-part="${name}"`).length - 1 }, (_, i) => ({ toString: () => `${name}${i}`, querySelectorAll: (q: string) => `${name}${i} ${q}` }));
    BUILD.accelerators({ fromTo: (t: unknown, from: Values, to: Values, at: number) => void tweens.push({ id: String(t), from, to, at }) } as never, parts as never);
    const drops = tweens.filter((t) => "z" in t.to);
    expect(drops.map((t) => t.id)).toEqual(BULB.map((_, i) => `slab${i}`));
    drops.slice(1).forEach((t, i) => expect(t.at).toBeGreaterThan(drops[i]!.at));
    // From above: BULB_LOOK.drop units, as px of the size it is drawn at.
    const slab = { closest: () => ({ clientWidth: 960, clientHeight: 800 }) };
    for (const t of drops) expect([(t.from.z as (i: number, s: unknown) => number)(0, slab), t.to.z]).toEqual([BULB_LOOK.drop * BULB_LOOK.scale * 2, 0]);
    const turns = tweens.filter((t) => "--twist" in t.to);
    expect(turns).toHaveLength(BULB.length);
    for (const { from, to } of turns) {
      expect([from.rotation, from.rotationX]).toEqual([from["--twist"]! * BULB_LOOK.twist, from["--twist"]! * BULB_LOOK.tip]);
      expect([to.rotation, to.rotationX, to["--twist"]]).toEqual([0, 0, 0]);
    }
    // What fades is a slab's single faces, the shadow and the lights; never a slab or the object.
    const faded = tweens.filter((t) => "opacity" in t.to).map((t) => t.id);
    expect(faded.filter((id) => !/^(shadow|light)\d/.test(id))).toEqual(BULB.map((_, i) => `slab${i} .rp-face`));
    const lit = tweens.find((t) => t.id.startsWith("light"))!;
    expect(lit.at).toBeGreaterThanOrEqual(Math.max(...drops.map((t) => t.at + t.to.duration!)) - 1e-9);
    expect(tweens.find((t) => t.id === "object0")).toMatchObject({ from: { rotation: BULB_LOOK.turnFrom }, to: { rotation: BULB_LOOK.turn, duration: 1 }, at: 0 });
  });
});
