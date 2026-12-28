import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Home from "@/site/pages/home";
import { BUILD, IDLE_ATTR, START, idleFor } from "@/site/motion/sector-motion";
import { SectorDrawing, type Sector } from "./sector-drawings";
import { BOARD_POSES, BULB, BULB_LOOK, BULB_SCROLL, BULB_SIDES, CELLS, FILAMENT, HALL, holdsFilament, inkOf } from "./sector-geometry";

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
        for (const key of ["x", "y", "rotation", "strokeDashoffset", "z", "rotationX"]) if (key in to) last.set(`${(target as { id: string }[])[0]?.id ?? (target as { id: string }).id}.${key}`, to[key] as number);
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
  const keyframes = (name: string) => rules.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?\\n {4}\\})\\s*\\n {2}\\}`))![1]!.replace(/\s+/g, " ").trim();

  it("is a stack of the roadmap's hexagonal prisms, at most 250 elements in all", () => {
    expect(html.match(/<(?!\/)/g)!.length).toBeLessThanOrEqual(250);
    expect(html.match(/class="rp-prism rp-solid"/g)).toHaveLength(BULB.length);
    expect(html.match(/rp-side-\d/g)).toHaveLength(BULB_SIDES.length * BULB.length);
    // The two sides left out face away from the viewer all the way, however far a slab is turned.
    for (const k of [0, 1, 2, 3, 4, 5].filter((k) => !(BULB_SIDES as readonly number[]).includes(k)))
      for (const turn of [BULB_LOOK.turnFrom, BULB_LOOK.turn]) for (const twist of [-1, 0, 1]) expect(Math.cos(((k * 60 + turn + twist * BULB_LOOK.twist) * Math.PI) / 180)).toBeLessThan(0);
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
    expect(bodyOf(".bulb-place")).toMatch(/--bulb-line: color-mix\(in srgb, var\(--color-canvas\) calc\(var\(--bulb-edge\) \* 1%\), transparent\);/);
    expect(bodyOf(".bulb .rp-side")).toMatch(/linear-gradient\(var\(--bulb-line\) 0 0\)/);
    // Three tones for the three sides in view, from the light to the shade.
    expect(inkOf(0)).toBeLessThan(inkOf(5));
    expect(inkOf(5)).toBeLessThan(inkOf(4));
    for (const k of BULB_SIDES) {
      expect(inkOf(k)).toBeGreaterThanOrEqual(BULB_LOOK.shadeLit);
      expect(inkOf(k)).toBeLessThanOrEqual(BULB_LOOK.shadeDark);
    }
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
    // The rest are the motion's, and the markup's (the rim's inset, and the light: --bulb-ink-*).
    const styled = names.filter((n) => !/-(turn-from|drop|twist|tip|inset|light|shade-lit|shade-dark)$/.test(n));
    const worked = ["unit", "line", "shine", ...BULB_SIDES.flatMap((k) => [`ink-${k}`, `tone-${k}`])].map((n) => `--bulb-${n}`);
    expect(new Set([...rules.matchAll(/var\((--bulb-[\w-]+)\)/g)].map((m) => m[1]))).toEqual(new Set([...styled, ...worked]));
    for (const k of BULB_SIDES) expect(html).toContain(`--bulb-ink-${k}:${inkOf(k)}`);
    const motion = read("site", "motion", "sector-motion.tsx");
    for (const n of ["turnFrom", "turn", "drop", "twist", "tip", "scale"]) expect(motion, n).toContain(`BULB_LOOK.${n}`);
    expect(BULB_LOOK).toMatchObject({ tilt: 24, turnFrom: 30, perspective: 1200 });
  });

  it("is never drawn flat by Safari: nothing round the model clips, filters or fades it, and only the object is will-change", () => {
    expect(rules).not.toMatch(/filter|blend|mask|clip|isolation|contain:/);
    expect(bodyOf(".sector-card:has(.bulb)")).toContain("overflow: visible;");
    // Nor does it fall flat where the card centres its drawing (a tablet held upright).
    expect(bodyOf('[data-sectors-mode="pin"] .sector-art:has(.bulb)')).toContain("align-self: stretch;");
    // The only opacity in its styles is the lights' slow breath, on the drawn lines themselves.
    expect(rules.match(/[^-]opacity:/g)).toHaveLength(1);
    expect(keyframes("bulb-breath")).toMatch(/^50% \{ opacity: calc\(1 - var\(--bulb-breath\) \/ 100\); \}$/);
    expect(rules.match(/will-change/g)).toHaveLength(1);
    expect(bodyOf(".bulb-object")).toContain("will-change: transform;");
    expect(rules).toMatch(/\.bulb-camera,\s*\.bulb-object,\s*\.bulb-place,\s*\.bulb-slab,\s*\.bulb \.rp-prism \{\s*-webkit-transform-style: preserve-3d;\s*transform-style: preserve-3d;\s*\}/);
    expect(bodyOf(".bulb .rp-side")).toContain("-webkit-backface-visibility: hidden;");
  });

  it("stands finished and lit without motion", () => {
    expect(bodyOf(".bulb-object")).toContain("transform: rotate(calc(var(--bulb-turn) * 1deg));");
    expect(html).not.toMatch(/opacity|visibility|transform|data-bulb-idle/);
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
    const turns = tweens.filter((t) => "rotationX" in t.to);
    expect(turns.map((t) => t.id)).toEqual(BULB.map((_, i) => `slab${i}`));
    turns.forEach(({ from, to }, i) => {
      const way = i % 2 ? -1 : 1;
      expect([from.rotation, from.rotationX]).toEqual([way * BULB_LOOK.twist, way * BULB_LOOK.tip]);
      expect([to.rotation, to.rotationX]).toEqual([0, 0]);
    });
    // Each eases out into its place, several others already on their way.
    for (const t of [...drops, ...turns]) expect((t.to as Record<string, unknown>).ease).toBe("power2.out");
    // What fades is a slab's single faces, the shadow and the lights; never a slab or the object.
    const faded = tweens.filter((t) => "opacity" in t.to).map((t) => t.id);
    expect(faded.filter((id) => !/^(shadow|light)\d/.test(id))).toEqual(BULB.map((_, i) => `slab${i} .rp-face`));
    const lit = tweens.find((t) => t.id.startsWith("light"))!;
    expect(lit.at).toBeGreaterThanOrEqual(Math.max(...drops.map((t) => t.at + t.to.duration!)) - 1e-9);
    expect(tweens.find((t) => t.id === "object0")).toMatchObject({ from: { rotation: BULB_LOOK.turnFrom }, to: { rotation: BULB_LOOK.turn, duration: 1 }, at: 0 });
  });

  // The other cards' way from START to their place, in screens (the place is 19% down and 20px).
  const PLACE = { top: 0.19, more: 20, height: 0.62, below: 0.4 };

  it("is put together over 2.5 times the scrolling the other drawings take", () => {
    for (const screen of [800, 844]) {
      const share = (BULB_SCROLL.build * screen) / ((START - PLACE.top) * screen - PLACE.more);
      expect(share, String(screen)).toBeGreaterThan(2.4);
      expect(share, String(screen)).toBeLessThan(2.65);
    }
    const motion = read("site", "motion", "sector-motion.tsx");
    expect(motion).toContain("end: () => (bulb ? `+=${Math.round(screenHeight() * BULB_SCROLL.build)}` : `top ${held()}px`),");
    expect(motion).toContain("(bulb ? BULB_SCROLL.start : START)");
  });

  it("then stays whole and held for at least 1.2 screens before the next card starts to cover it, this card only", () => {
    const touch = read("site", "home-touch.css");
    const extra = [
      Number(bodyOf('[data-sectors-mode="pin"] .sector-slot:has(.bulb)::after').match(/height: calc\((\d+)svh \+ 20px\);/)![1]) / 100,
      Number(touch.match(/\.site\[data-hold="sticky"\] \[data-sectors-mode="pin"\] \.sector-slot:has\(\.bulb\)::after \{\s*height: calc\(([\d.]+) \* var\(--screen\) \+ 20px\);/)![1]),
    ];
    expect(css).toContain("margin: 0 auto 40svh;");
    for (const e of extra) {
      // From its start to the next card's top at this one's foot, less the assembly.
      const hold = BULB_SCROLL.start - PLACE.top + PLACE.below + e - BULB_SCROLL.build;
      expect(hold).toBeGreaterThanOrEqual(1.2);
      expect(hold).toBeCloseTo(BULB_SCROLL.hold, 5);
    }
    expect(css.match(/\.sector-slot[^{]*::after/g)).toEqual([".sector-slot:has(.bulb)::after"]);
  });

  it("drifts slab by slab only once it is whole and in view, and is paused off screen and in a hidden tab", () => {
    expect(idleFor({ isActive: false, progress: 0 }, false)).toBe("wait");
    expect(idleFor({ isActive: true, progress: 0.5 }, false)).toBe("run");
    expect(idleFor({ isActive: true, progress: 0.5 }, true)).toBe("pause");
    expect(idleFor({ isActive: false, progress: 1 }, false)).toBe("pause");
    const motion = read("site", "motion", "sector-motion.tsx");
    // From the end of the assembly until the next card is held over it; never set before the bulb was once whole.
    expect(motion).toMatch(/trigger: next, start: \(\) => timeline\.scrollTrigger!\.end, end: \(\) => `top \$\{held\(\)\}px`, [^}]*onToggle: tell, onLeaveBack: tell, onRefresh: tell/);
    expect(motion).toContain('if (idle !== "wait" || bulb.hasAttribute(IDLE_ATTR)) bulb.setAttribute(IDLE_ATTR, idle);');
    expect([...motion.matchAll(/addEventListener\("(\w+)"/g)].map((m) => m[1])).toEqual(["visibilitychange"]);
    expect(motion).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|ticker|onUpdate|scrollY/);
    expect(IDLE_ATTR).toBe("data-bulb-idle");

    // Every animation is inside the motion query, needs the attribute, and is paused unless it says "run".
    const [outside, inside] = rules.split("@media (prefers-reduced-motion: no-preference) {") as [string, string];
    expect(outside).not.toMatch(/animation/);
    expect(rules.match(/animation: /g)).toHaveLength(2);
    expect(inside).toMatch(/^\s*\[data-bulb-idle\] \.bulb-place \{\s*animation: bulb-drift [^;]* infinite paused;\s*\}/);
    expect(inside).toMatch(/:is\(\[data-bulb-idle="run"\], \[data-bulb-idle="pause"\]\) :is\(\.bulb-wire, \.bulb-rim\) \{\s*animation: bulb-breath [^;]* infinite paused;\s*\}/);
    expect(rules.match(/animation-play-state: running;/g)).toHaveLength(1);
    expect(inside).toMatch(/\[data-bulb-idle="run"\] :is\(\.bulb-place, \.bulb-wire, \.bulb-rim\) \{\s*animation-play-state: running;/);
  });

  it("drifts by a couple of px and half a degree, transform only, the wave going up from the foot", () => {
    expect(BULB_LOOK.drift).toBeGreaterThanOrEqual(1.5);
    expect(BULB_LOOK.drift).toBeLessThanOrEqual(2.5);
    expect(BULB_LOOK.sway).toBe(0.5);
    expect(BULB_LOOK.period).toBeGreaterThanOrEqual(5);
    expect(BULB_LOOK.period).toBeLessThanOrEqual(7);
    expect([BULB_LOOK.breath, BULB_LOOK.breathPeriod]).toEqual([8, 4]);
    // One custom property sets each slab behind the one under it.
    expect([...html.matchAll(/--i:(\d+)/g)].map((m) => Number(m[1]))).toEqual(BULB.map((_, i) => i));
    expect(rules).toContain("calc(var(--i) * var(--bulb-phase) * 1s)");
    expect(BULB_LOOK.phase).toBeGreaterThan(0);
    expect((BULB.length - 1) * BULB_LOOK.phase).toBeLessThan(BULB_LOOK.period);
    const drift = keyframes("bulb-drift");
    expect([...new Set([...drift.matchAll(/([\w-]+): /g)].map((m) => m[1]))]).toEqual(["transform", "animation-timing-function"]);
    // It sets out from rest, so nothing jumps when it starts.
    expect(drift).toMatch(/^0%, 100% \{ transform: translateZ\(calc\(var\(--z\) \* var\(--u\)\)\);/);
    // Two neighbours never close the gap between them (1 unit; 0.76px on a small phone).
    expect(2 * BULB_LOOK.drift * Math.sin((Math.PI * BULB_LOOK.phase) / BULB_LOOK.period)).toBeLessThan(0.7);
    expect(read("index.css").match(/Approved exception: slow idle drift of the bulb layers \(pending Ebin\)/g)).toHaveLength(1);
    expect(read("site", "components", "sector-drawings.tsx")).toContain("Approved exception: slow idle drift of the bulb layers (pending Ebin)");
  });
});
