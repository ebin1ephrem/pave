import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Home from "@/site/pages/home";
import { BUILD, IDLE_ATTR, idleFor } from "@/site/motion/sector-motion";
import { SectorDrawing, type Sector } from "./sector-drawings";
import { BOARD, BULB, CELLS, COMB, CROWN, FILAMENT, HALL, SECTOR_LOOK, SECTOR_SCROLL, TASSEL, TRIM, facing, holdsFilament, inkOf, lookOf, sidesOf, type Piece } from "./sector-geometry";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const [block, modelCss] = css.slice(css.indexOf("/* The sector cards (src/site/components/sector-cards.tsx)"), css.indexOf("/* The home page's ending (src/site/components/closing.tsx)")).split("/* The sector objects:") as [string, string];
const page = renderToStaticMarkup(<MemoryRouter><Home /></MemoryRouter>);
const cards = [...page.matchAll(/<a [^>]*data-sector-card=""[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
const SECTORS: Sector[] = ["incubators", "accelerators", "universities", "government"];
const FACES = ".rp-face:not(.model-lime .rp-face)";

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

type Values = Record<string, unknown>;
type Tween = { id: string; from: Values; to: Values; at: number; end: number };
const html = Object.fromEntries(SECTORS.map((s) => [s, renderToStaticMarkup(<SectorDrawing sector={s} />)])) as Record<Sector, string>;
/** The pieces of each object as they are drawn: from the ground up, or from the centre out. */
const PIECES: Record<Sector, Piece[]> = {
  incubators: CELLS,
  accelerators: BULB,
  universities: [...CROWN, BOARD, ...TRIM, ...TASSEL],
  government: [...HALL.steps, ...HALL.columns, ...HALL.roof],
};
const BOX = { closest: () => ({ clientWidth: 960, clientHeight: 800 }) }; // twice the size of the numbers

/** What a timeline is told to do, by the names of the parts. */
function tweensOf(sector: Sector): Tween[] {
  const tweens: Tween[] = [];
  const note = (target: unknown, from: Values, to: Values, at: number) => {
    for (const t of [target].flat(3)) tweens.push({ id: String(t), from, to, at, end: at + (to.duration as number) });
  };
  const links = sector === "universities" ? TASSEL.length : 0;
  const cache = new Map<string, unknown[]>();
  const parts = (name: string): unknown[] => {
    if (!cache.has(name))
      cache.set(name, Array.from({ length: html[sector].split(`data-part="${name}"`).length - 1 }, (_, i) => ({
        toString: () => `${name}${i}`,
        querySelectorAll: (q: string) => (name === "tassel" ? parts("slab").slice(-links) : [`${name}${i} ${q}`]),
      })));
    return cache.get(name)!;
  };
  const timeline = { fromTo: note, to: (t: unknown, to: Values, at: number) => note(t, {}, to, at) };
  BUILD[sector](timeline as never, parts as never);
  return tweens;
}
/** When each piece first shows, in the order they are drawn. */
const arrivals = (sector: Sector) => PIECES[sector].map((_, i) => tweensOf(sector).find((t) => t.id === `slab${i} ${FACES}`)!.at);

const rules = modelCss.replace(/^[\s\S]*?\*\//, "").replace(/\/\*[\s\S]*?\*\//g, "");
const bodyOf = (selector: string) => rules.split("}").find((r) => r.split("{")[0]!.trim() === selector)?.split("{")[1] ?? "";
const keyframes = (name: string) => rules.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?\\n {4}\\})\\s*\\n {2}\\}`))![1]!.replace(/\s+/g, " ").trim();
const motion = read("site", "motion", "sector-motion.tsx");
const nameOf = (n: string) => `--model-${n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

describe.each(SECTORS)("the %s' object", (sector) => {
  const look = lookOf(sector);
  const tweens = tweensOf(sector);

  it("is made of the roadmap's hexagonal prisms, at most 250 elements in all, with nothing to read", () => {
    expect(html[sector].match(/<(?!\/)/g)!.length).toBeLessThanOrEqual(250);
    const lime = PIECES[sector].filter((p) => p.lime).length;
    expect(html[sector].match(/class="rp-prism rp-solid"/g)).toHaveLength(PIECES[sector].length + lime);
    expect(html[sector].match(/data-part="slab"/g)).toHaveLength(PIECES[sector].length);
    expect(html[sector]).not.toContain("NaN");
    expect(html[sector].replace(/<[^>]+>/g, "")).toBe("");
  });

  it("shows its sides in 3 or 4 distinct tones, the ones left out never facing the viewer", () => {
    const tones = new Set<number>();
    for (const p of PIECES[sector]) {
      const seen = sidesOf(look, p);
      for (const k of [0, 1, 2, 3, 4, 5].filter((k) => !seen.includes(k)))
        for (const turn of [look.turnFrom, look.turn]) for (const way of [-1, 0, 1]) expect(Math.cos(((facing(k, p) + turn + way * look.twist) * Math.PI) / 180)).toBeLessThan(0);
      if (p.spin === undefined && p.stretch === undefined) for (const k of seen) if (Math.cos(((facing(k, p) + look.turn) * Math.PI) / 180) > 0) tones.add(inkOf(look, k, p));
    }
    expect(tones.size).toBeGreaterThanOrEqual(3);
    expect(tones.size).toBeLessThanOrEqual(4);
    // Ink is never more than about half of a face, and the face is see-through.
    for (const tone of tones) expect(tone + look.ring).toBeLessThan(60);
    for (const alpha of [look.top, look.side]) expect(alpha).toBeLessThan(80);
  });

  it("stands finished and lit without motion", () => {
    expect(html[sector]).not.toMatch(/opacity|visibility|transform|data-model-idle/);
    expect(html[sector]).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(page).toContain('data-sectors-mode="still"');
  });

  it("ends in its place by the end of its scroll, its lime last of all", () => {
    expect(Math.max(...tweens.map((t) => t.end))).toBeCloseTo(1, 9);
    const last = new Map<string, unknown>();
    for (const t of [...tweens].sort((a, b) => a.at - b.at)) for (const key of ["z", "rotation", "rotationX", "rotationY", "opacity", "--grow"]) if (key in t.to) last.set(`${t.id}|${key}`, t.to[key]);
    for (const [key, value] of last) expect(value, key).toBe(key === "object0|rotation" ? look.turn : /opacity|--grow/.test(key) ? 1 : 0);
    const lit = tweens.filter((t) => /^(light|lime)\d/.test(t.id));
    expect(lit.length).toBeGreaterThan(0);
    const landed = Math.max(...tweens.filter((t) => /^(slab|tassel)\d/.test(t.id)).map((t) => t.end));
    for (const t of lit) {
      expect(t.at).toBeGreaterThanOrEqual(landed - 1e-9);
      expect([t.from.opacity, t.to.opacity]).toEqual([0, 1]);
    }
    expect(tweens.find((t) => t.id === "object0")).toMatchObject({ from: { rotation: look.turnFrom }, to: { rotation: look.turn, duration: 1 }, at: 0 });
  });

  it("fades only single faces, the shadow and the lights, never a piece or the object", () => {
    for (const t of tweens.filter((t) => "opacity" in t.to)) expect(t.id).toMatch(/^(shadow\d+|light\d+|lime\d+ \.rp-face|slab\d+ \.rp-face:not\(\.model-lime \.rp-face\))$/);
    PIECES[sector].forEach((_, i) => expect(tweens.filter((t) => t.id === `slab${i} ${FACES}`)).toHaveLength(1));
  });

  it("moves each piece one way only: out of the ground, or down from above, turning flat", () => {
    PIECES[sector].forEach((p, i) => {
      const own = tweens.filter((t) => t.id === `slab${i}`);
      if (p.kind === "link") return expect(own).toEqual([]);
      if (p.grow) {
        expect(own).toHaveLength(1);
        expect(own[0]!.to["--grow"]).toBe(1);
        expect(own[0]!.from["--grow"]).toBeLessThan(0.05);
        return;
      }
      const way = i % 2 ? -1 : 1;
      expect((own[0]!.from.z as (i: number, s: unknown) => number)(0, BOX)).toBeCloseTo(look.drop * look.scale * 2, 6);
      expect(own[1]!.from).toEqual({ rotation: way * look.twist, rotationX: way * look.tip });
      for (const t of own) expect(t.to.ease).toBe("power2.out");
    });
  });
});

describe("the order each object is put together in", () => {
  const rising = (list: number[]) => list.slice(1).forEach((at, i) => expect(at).toBeGreaterThan(list[i]!));

  it("the honeycomb: a ripple from the centre cell outwards, 19 cells of different heights, the lime core in the first", () => {
    expect(CELLS).toHaveLength(19);
    expect(CELLS.map((c) => c.wave)).toEqual([0, ...[1, 2, 3].flatMap((w) => Array<number>(6).fill(w))]);
    rising(arrivals("incubators"));
    expect(CELLS.findIndex((c) => c.lime)).toBe(0);
    expect(CELLS.filter((c) => c.lime)).toHaveLength(1);
    expect(new Set(CELLS.map((c) => c.h)).size).toBeGreaterThan(5);
    expect(Math.max(...CELLS.slice(1).map((c) => c.h))).toBeLessThan(CELLS[0]!.h);
    // No two cells touch, and the core stays inside its cell.
    CELLS.forEach((a, i) => CELLS.slice(i + 1).forEach((b) => expect(Math.hypot(a.x! - b.x!, a.y! - b.y!)).toBeGreaterThan(Math.sqrt(3) * COMB.r + 1)));
    const { lime, h, r } = CELLS[0]!;
    expect([lime!.r < r, lime!.z + lime!.h < h]).toEqual([true, true]);
  });

  it("the lightbulb: screw, neck, dome, cap, each slab on the one below, as before", () => {
    rising(arrivals("accelerators"));
    const of = (kind: string) => BULB.filter((s) => s.kind === kind);
    expect([of("screw").length, of("neck").length, of("dome").length, of("cap").length]).toEqual([4, 2, 8, 1]);
    expect(BULB.map((s) => s.kind)).toEqual(["screw", "neck", "dome", "cap"].flatMap((k) => of(k).map((s) => s.kind)));
    const dome = of("dome").map((s) => s.r);
    const widest = dome.indexOf(Math.max(...dome));
    dome.slice(1).forEach((r, i) => expect(Math.sign(r - dome[i]!)).toBe(i < widest ? 1 : -1));
    expect(of("cap")[0]!.r).toBeLessThan(dome.at(-1)!);
    BULB.slice(1).forEach((s, i) => expect(s.z).toBeGreaterThan(BULB[i]!.z + BULB[i]!.h));
    // The filament, one piece to a slab, inside the glass.
    const holding = BULB.filter(holdsFilament);
    expect(html.accelerators.match(/class="rp-face model-wire"/g)).toHaveLength(holding.length);
    for (const s of holding) expect(s.kind).not.toMatch(/screw|cap/);
    for (const [x, z] of FILAMENT) expect(Math.abs(x)).toBeLessThan(BULB.filter((s) => s.z <= z).at(-1)!.r * 0.866);
  });

  it("the graduation cap: the crown, the board last of the slabs, then its trim and the tassel, which swings and hangs", () => {
    expect(CROWN).toHaveLength(4);
    const at = arrivals("universities");
    rising(at.slice(0, CROWN.length + 1));
    const [crown, trim, tassel] = [at.slice(0, 4), at.slice(5, 7), at.slice(7)];
    expect(Math.min(...trim)).toBeGreaterThan(at[4]!);
    expect(at[4]).toBeGreaterThan(Math.max(...crown));
    expect(Math.min(...tassel)).toBeGreaterThan(Math.max(...trim));
    // A thin board, wider than it is deep, well over the crown.
    expect(BOARD.h).toBeLessThan(CROWN[0]!.h);
    expect(BOARD.r).toBeGreaterThan(1.3 * CROWN[0]!.r);
    expect(BOARD.stretch![1] / BOARD.stretch![0]).toBeGreaterThan(1.2);
    [...CROWN, BOARD].slice(1).forEach((s, i) => expect(s.z).toBeGreaterThan([...CROWN, BOARD][i]!.z + [...CROWN, BOARD][i]!.h));
    // Every link is lime, and hangs under the one before.
    for (const link of TASSEL) expect(link.lime).toBeDefined();
    TASSEL.slice(1).forEach((l, i) => expect(l.z + l.h).toBeLessThan(TASSEL[i]!.z));
    const swing = tweensOf("universities").filter((t) => t.id === "tassel0");
    expect(swing.map((t) => t.to.rotationY)).toEqual([13, 0]);
    expect(swing[0]!.from.rotationY).toBeLessThan(-45);
    expect(swing[1]!.at).toBeCloseTo(swing[0]!.end, 9);
  });

  it("the hall: three steps, six columns one after another, then the roof with its lime band under the beam", () => {
    expect([HALL.steps.length, HALL.columns.length]).toEqual([3, 6]);
    rising(arrivals("government"));
    expect(HALL.roof.map((s) => s.kind)).toEqual(["band", "beam", "pediment", "crest"]);
    expect(HALL.roof.filter((s) => s.lime).map((s) => s.kind)).toEqual(["band"]);
    HALL.roof.slice(1).forEach((s, i) => expect(s.z).toBeGreaterThan(HALL.roof[i]!.z + HALL.roof[i]!.h));
    const floor = HALL.steps[2]!.z + HALL.steps[2]!.h;
    for (const c of HALL.columns) {
      expect(c.z).toBeGreaterThan(floor);
      expect(c.z + c.h).toBeLessThan(HALL.roof[0]!.z);
      expect(c.h).toBeGreaterThan(4 * c.r);
    }
    // The roof does not come down before the last column is up.
    const tweens = tweensOf("government");
    expect(tweens.find((t) => t.id === "slab9" && "z" in t.to)!.end).toBeGreaterThan(tweens.find((t) => t.id === "slab8")!.end);
  });
});

describe("the look they share", () => {
  it("is one block, the bulb's values for all and a few of its own for each, and every number of it is used", () => {
    expect(SECTOR_LOOK.accelerators).toEqual({});
    // The lightbulb as it was approved.
    expect(lookOf("accelerators")).toMatchObject({
      tilt: 24, turnFrom: 30, turn: 42, perspective: 1200, scale: 1.12, top: 54, side: 52, shadeLit: 9, shadeDark: 46, light: 52, sheen: 42, under: 9, ring: 12,
      edge: 60, rim: 45, rimWidth: 3.5, inset: 2, tint: 9, wire: 38, halo: 38, shadow: 20, drop: 40, twist: 34, tip: 9, drift: 2, sway: 0.5, period: 6, phase: 0.3, breath: 8, breathPeriod: 4,
    });
    for (const s of SECTORS) {
      for (const n of Object.keys(SECTOR_LOOK[s])) expect(SECTOR_LOOK.base, n).toHaveProperty(n);
      // Faces, edges, lime and the drift are the same for all.
      expect(Object.keys(SECTOR_LOOK[s]).filter((n) => !/^(tilt|turnFrom|turn|scale|foot|twist|tip|shadow|shadowWidth|shadowDepth)$/.test(n))).toEqual([]);
      for (const [n, value] of Object.entries(lookOf(s))) expect(html[s]).toContain(`${nameOf(n)}:${value}`);
    }
    const used = new Set([...rules.matchAll(/var\((--model-[\w-]+)\)/g)].map((m) => m[1]));
    const elsewhere = ["turnFrom", "drop", "twist", "tip", "inset", "light", "shadeLit", "shadeDark"]; // the motion's and the markup's
    for (const n of Object.keys(SECTOR_LOOK.base)) expect(used.has(nameOf(n)), n).toBe(!elsewhere.includes(n));
    for (const n of ["turnFrom", "turn", "drop", "twist", "tip", "scale"]) expect(motion, n).toContain(`look.${n}`);
  });

  it("takes every colour from a token, with no dark line anywhere", () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect([...new Set([...rules.matchAll(/var\((--color-[\w-]+)\)/g)].map((m) => m[1]))].sort()).toEqual(["--color-accent", "--color-canvas", "--color-ink"]);
    expect(bodyOf(".model .rp-prism")).toMatch(/--rp-edge: color-mix\(in srgb, var\(--color-canvas\) [^;]*, transparent\);/);
    expect(bodyOf(".model-place")).toMatch(/--model-line: color-mix\(in srgb, var\(--color-canvas\) calc\(var\(--model-edge\) \* 1%\), transparent\);/);
    expect(bodyOf(".model .rp-side")).toMatch(/linear-gradient\(var\(--model-line\) 0 0\)/);
    const strokes = [...rules.matchAll(/(?:^|\s)(?:stroke|border[\w-]*|outline): ([^;]+);/g)].map((m) => m[1]!);
    expect(strokes).toHaveLength(3);
    for (const s of strokes) expect(s).toMatch(/^(none|var\(--color-accent\)|color-mix\(in srgb, var\(--color-accent\) [^#]*, transparent\))$/);
  });

  it("is never drawn flat by Safari: nothing round a model clips, filters or fades it, and only the object is will-change", () => {
    expect(rules).not.toMatch(/overflow|filter|blend|mask|clip|isolation/);
    expect(rules.match(/contain: [^;]+;/g)).toEqual(["contain: layout;"]);
    expect(block.match(/\.sector-card \{[^}]*\}/)![0]).not.toContain("overflow");
    expect(bodyOf('[data-sectors-mode="pin"] .sector-art')).toContain("align-self: stretch;");
    // The only opacity in its styles is the lights' slow breath, on single faces and drawn lines.
    expect(rules.match(/[^-]opacity:/g)).toHaveLength(1);
    expect(keyframes("model-breath")).toMatch(/^50% \{ opacity: calc\(1 - var\(--model-breath\) \/ 100\); \}$/);
    expect(rules.match(/will-change/g)).toHaveLength(1);
    expect(bodyOf(".model-object")).toContain("will-change: transform;");
    const solid = rules.split("}").find((r) => r.includes("transform-style: preserve-3d"))!;
    for (const n of ["-camera", "-object", "-place", "-slab", "-shape", "-lime", "-hang", "-swing", " .rp-prism"]) expect(solid).toContain(`.model${n}`);
    expect(bodyOf(".model .rp-side")).toContain("-webkit-backface-visibility: hidden;");
  });
});

describe("the scrolling each card takes", () => {
  // A card's place is 19% down and 20px, and there is 40% below each.
  const PLACE = { top: 0.19, more: 20, below: 0.4 };
  const touch = read("site", "home-touch.css");
  const { start, build, hold } = SECTOR_SCROLL;

  it("is about 1.8 times the share it had for putting the object together, the same for all four", () => {
    for (const screen of [800, 844]) {
      const share = (build * screen) / (0.65 * screen - 20);
      expect(share, String(screen)).toBeGreaterThan(1.75);
      expect(share, String(screen)).toBeLessThan(1.85);
    }
    expect(motion).toContain("end: () => `+=${Math.round(screenHeight() * build)}`,");
    expect(motion).toContain("const begins = () => `top ${Math.round(screenHeight() * start)}px`;");
  });

  it("then holds it whole for about 0.4 screens before the next card comes over it", () => {
    expect(hold).toBe(0.4);
    const extra = [
      Number(bodyOf('[data-sectors-mode="pin"] .sector-slot::after').match(/height: calc\(([\d.]+)svh \+ 20px\);/)![1]) / 100,
      Number(touch.match(/\.site\[data-hold="sticky"\] \[data-sectors-mode="pin"\] \.sector-slot::after \{\s*height: calc\(([\d.]+) \* var\(--screen\) \+ 20px\);/)![1]),
    ];
    expect(css).toContain("margin: 0 auto 40svh;");
    // From its start to the next card's top at this one's foot, less the assembly.
    for (const e of extra) expect(start - PLACE.top + PLACE.below + e - build).toBeCloseTo(hold, 5);
    expect(css.match(/\.sector-slot[^{]*::after/g)).toEqual([".sector-slot::after"]);
  });

  it("holds the last card as long, though none follows", () => {
    expect(block).toMatch(/\[data-sectors-mode="pin"\]::after \{\s*display: block;\s*height: 40svh;/);
    expect(touch).toMatch(/\[data-sectors-mode="pin"\]::after \{\s*height: calc\(0\.4 \* var\(--screen\)\);/);
  });
});

describe("the idle drift", () => {
  it("runs only once an object is whole and in view, and is paused off screen and in a hidden tab", () => {
    expect(IDLE_ATTR).toBe("data-model-idle");
    expect(idleFor({ isActive: false, progress: 0 }, false)).toBe("wait");
    expect(idleFor({ isActive: true, progress: 0.5 }, false)).toBe("run");
    expect(idleFor({ isActive: true, progress: 0.5 }, true)).toBe("pause");
    expect(idleFor({ isActive: false, progress: 1 }, false)).toBe("pause");
    expect(motion).toContain('if (idle !== "wait" || model.hasAttribute(IDLE_ATTR)) model.setAttribute(IDLE_ATTR, idle);');
    expect([...motion.matchAll(/addEventListener\("(\w+)"/g)].map((m) => m[1])).toEqual(["visibilitychange"]);
    expect(motion).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|ticker|onUpdate|scrollY/);
  });

  it("never moves two at once: it starts at the end of an assembly and stops where the next one starts", () => {
    expect(motion).toMatch(/start: \(\) => timeline\.scrollTrigger!\.end, end: next \? begins : gone, invalidateOnRefresh: true, onToggle: tell, onLeaveBack: tell, onRefresh: tell/);
    expect(motion).toMatch(/trigger: mark,\s*start: begins,/);
    // By then this one has been whole for its hold, and the next is part of the way over it.
    expect(SECTOR_SCROLL.start).toBeLessThan(0.19 + 0.62);
  });

  it("needs the attribute and the motion query, and is paused unless told to run", () => {
    const [outside, inside] = rules.split("@media (prefers-reduced-motion: no-preference) {") as [string, string];
    expect(outside).not.toMatch(/animation/);
    expect(rules.match(/animation: /g)).toHaveLength(2);
    expect(inside).toMatch(/^\s*\[data-model-idle\] \.model-place \{\s*animation: model-drift [^;]* infinite paused;\s*\}/);
    expect(inside).toMatch(/:is\(\[data-model-idle="run"\], \[data-model-idle="pause"\]\) :is\(\.model-wire, \.model-rim, \.model-lime \.rp-face\) \{\s*animation: model-breath [^;]* infinite paused;\s*\}/);
    expect(rules.match(/animation-play-state: running;/g)).toHaveLength(1);
    expect(inside).toMatch(/\[data-model-idle="run"\] :is\([^{]*\) \{\s*animation-play-state: running;/);
  });

  it("is a couple of px and half a degree, transform only, the wave going up from the foot or out from the centre", () => {
    const { drift, sway, period, phase, breath, breathPeriod } = SECTOR_LOOK.base;
    expect([drift, sway, period, breath, breathPeriod]).toEqual([2, 0.5, 6, 8, 4]);
    for (const s of SECTORS) {
      // One custom property sets each piece behind the one before.
      const beats = [...html[s].matchAll(/--i:([\d.]+)/g)].map((m) => Number(m[1]));
      expect(beats).toEqual(PIECES[s].map((p) => p.beat));
      beats.slice(1).forEach((b, i) => expect(b).toBeGreaterThanOrEqual(beats[i]!));
      expect(beats.at(-1)! * phase).toBeLessThan(period);
    }
    expect(rules).toContain("calc(var(--i) * var(--model-phase) * 1s)");
    const frames = keyframes("model-drift");
    expect([...new Set([...frames.matchAll(/([\w-]+): /g)].map((m) => m[1]))]).toEqual(["transform", "animation-timing-function"]);
    // It sets out from rest, so nothing jumps when it starts.
    const rest = bodyOf(".model-place").match(/transform: ([^;]+);/)![1]!;
    expect(frames.startsWith(`0%, 100% { transform: ${rest};`)).toBe(true);
    // Two neighbours in a stack never close the gap between them (1 unit; 0.76px on a small phone).
    expect(2 * drift * Math.sin((Math.PI * phase) / period)).toBeLessThan(0.7);
    // Nor do the columns reach the floor or the band.
    const reach = (a: Piece, b: Piece) => 2 * drift * Math.abs(Math.sin((Math.PI * phase * (a.beat - b.beat)) / period));
    for (const c of HALL.columns) {
      expect(reach(HALL.steps[2]!, c)).toBeLessThan((c.z - HALL.steps[2]!.z - HALL.steps[2]!.h) * 0.8);
      expect(reach(c, HALL.roof[0]!)).toBeLessThan((HALL.roof[0]!.z - c.z - c.h) * 0.8);
    }
  });

  it("is marked as an approved exception, once in the styles and once with the drawings", () => {
    const mark = /Approved exception: slow idle drift of the sector objects \(pending Ebin\)/g;
    expect(css.match(mark)).toHaveLength(1);
    expect(read("site", "components", "sector-drawings.tsx").match(mark)).toHaveLength(1);
    expect(css).not.toContain("drift of the bulb layers");
  });
});
