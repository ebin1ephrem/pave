import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closingLayer } from "@/site/motion/closing-dots";
import { Closing } from "./closing";
import { CARD_STEP, COVER, FIELD_COUNT, INSET, STAR, makeCardDots, makeField, makeTargets, zoomTo } from "./closing-geometry";
import { CLOSING_START, CORNER, DEPTHS, PART, PERSPECTIVE, SCREENS, TILT, closing, leaning } from "./closing-passage";
import { CtaBand, FOOTER, SiteFooter } from "./site-layout";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const block = css.slice(css.indexOf("/* The home page's ending (src/site/components/closing.tsx)"), css.indexOf("/* The climb (src/site/components/climb.tsx)"));
const motion = read("site", "motion", "closing-motion.tsx");
const host = read("site", "components", "closing.tsx");
const html = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, "|").split("|").filter((t) => t.trim());

/** How far a point from the middle is outside a rounded rectangle (px; below 0 inside). */
const outside = (x: number, y: number, w: number, h: number, corner = CORNER) => {
  const [cx, cy] = [Math.abs(x) - (w / 2 - corner), Math.abs(y) - (h / 2 - corner)];
  return (cx > 0 && cy > 0 ? Math.hypot(cx, cy) : Math.max(cx, cy)) - corner;
};
const CARDS = [[1128, 420.53], [937, 355.41], [1128, 426.47]] as const;

describe("the closing's order and length", () => {
  it("plays in order and fits its reserve; the words wait for the finished card, which stands for a while", () => {
    expect(host).toContain(`h-[${SCREENS * 100}vh]`);
    for (const [from, to] of Object.values(PART)) expect([from >= 0, from < to, to < SCREENS]).toEqual([true, true, true]);
    const starts = (["merge", "solid", "gone", "held", "swell", "burst", "zoom"] as const).map((name) => PART[name][0]);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    // The crossfade: the dots go only while the card comes in or stands; the layers wait until it hides them.
    expect(PART.merge[1]).toBeLessThan(PART.solid[1]);
    expect(PART.solid[1]).toBeLessThan(PART.gone[1]);
    expect(PART.layers[0]).toBeGreaterThanOrEqual(PART.solid[1]);
    // It ends flat and still, and only then come the words, over a short distance.
    for (const name of ["solid", "gone", "flat", "layers"] as const) expect(PART[name][1], name).toBeLessThanOrEqual(PART.words[0]);
    expect(PART.words[1] - PART.words[0]).toBeLessThanOrEqual(0.15);
    expect(PART.held[0]).toBe(PART.flat[1]);
    expect(PART.wordsOut[0] - PART.words[1]).toBeGreaterThanOrEqual(0.3);
    expect(PART.swell[1]).toBeLessThanOrEqual(PART.fade[0]);
    expect(DEPTHS).toHaveLength(3);
    // The stretch in which the window stays ink begins before the dots' own ends: no place on the page is in neither.
    expect(PART.zoom[1] + 0.05).toBeLessThan(SCREENS);
    expect(motion).toContain("((PART.zoom[1] + 0.05) / SCREENS) * reserve.offsetHeight");
    expect(motion).toContain("start: inked, endTrigger: footer,");
  });

  it("is at most 65 percent of its first length, from the dots' first sight to the whole footer", () => {
    // In screens: the questions from 85% down the window to its top, the pin, and the footer's own way in. The
    // questions' section, as measured at 1024x700, 1280x800 and 1900x910, is 297 to 329px high.
    const FIRST_SCREENS = 3.8;
    const length = (pin: number, questions: number) => 0.85 + questions + pin + 1;
    for (const questions of [297 / 700, 329 / 800, 329 / 910]) expect(length(SCREENS, questions) / length(FIRST_SCREENS, questions)).toBeLessThanOrEqual(0.65);
    expect(motion).toContain('part("show", { trigger: questions, start: "top 85%"');
  });

  it("reads its switches from the triggers' progress, never from isActive, which a refresh can leave behind", () => {
    expect(motion).toContain("const within = (self: { progress: number }) => self.progress > 0 && self.progress < 1;");
    expect(motion.replace(/\/\/.*/g, "")).not.toContain("isActive");
  });

  it("goes straight from the dots to the card: no shape in between, in the code or the styles", () => {
    const files = ["closing.tsx", "closing-passage.ts", "closing-geometry.ts", "closing.test.tsx"].map((f) => read("site", "components", f)).concat(motion, read("site", "motion", "closing-dots.ts"), block);
    for (const file of files) expect(file).not.toMatch(new RegExp(["hexa" + "gon", "clip" + "Path", "clip" + "-path", "poly" + "gon"].join("|"), "i"));
  });

  it("is scrubbed all the way, so scrolling up goes back through the same states", () => {
    expect(motion).toContain("const common = { scrub: true, invalidateOnRefresh: true } as const;");
    expect(motion.match(/\.\.\.common/g)).toHaveLength(2);
    // The card's lean and the dots' are one: the same times and the same curve.
    expect(motion).toMatch(/fromTo\(turn, level, \{ \.\.\.leant, duration: back\.duration, ease: "sine\.inOut" \}, back\.at\)/);
    expect(motion).toMatch(/fromTo\(closing, \{ lean: 0 \}, \{ lean: 1, duration: back\.duration, ease: "sine\.inOut", immediateRender: false \}, back\.at\)/);
    expect(motion).toMatch(/to\(turn, \{ \.\.\.level, duration: flat\.duration, ease: "sine\.inOut" \}, flat\.at\)/);
    expect(motion).toMatch(/to\(closing, \{ lean: 0, duration: flat\.duration, ease: "sine\.inOut" \}, flat\.at\)/);
    expect(motion).toContain("const [level, leant] = [{ rotationX: 0, rotationY: 0, z: 0 }, { rotationX: TILT.x, rotationY: TILT.y, z: TILT.z }];");
  });
});

describe("the ending's dots", () => {
  it("are a few hundred behind the questions, the same every time", () => {
    const field = makeField();
    expect(field.count).toBe(FIELD_COUNT);
    expect(FIELD_COUNT).toBeGreaterThan(300);
    expect(FIELD_COUNT).toBeLessThan(500);
    expect(makeField()).toEqual(field);
    for (const n of field.rest) expect(n >= 0 && n <= 1).toBe(true);
    expect(COVER(CARD_STEP)).toBeGreaterThan(CARD_STEP / Math.sqrt(3));
  });

  it("gather inside the card's rectangle, along its whole edge and evenly over it, and fill it when swollen", () => {
    for (const [w, h] of CARDS) {
      const { places, cover } = makeTargets(w, h);
      expect(places).toHaveLength(FIELD_COUNT * 2);
      const dots = Array.from({ length: FIELD_COUNT }, (_, i) => [places[i * 2]!, places[i * 2 + 1]!] as const);
      const onEdge = dots.filter(([x, y]) => Math.abs(outside(x, y, w, h) + INSET) < 0.01);
      expect(onEdge.length).toBeGreaterThan(100);
      // Inside with their own radius (2.6px) and drift to spare.
      for (const [x, y] of dots) expect(outside(x, y, w, h)).toBeLessThanOrEqual(-INSET + 0.01);
      const nearest = (x: number, y: number) => Math.min(...dots.map(([a, b]) => Math.hypot(a - x, b - y)));
      for (let x = -w / 2; x <= w / 2; x += 11) for (const y of [-h / 2, h / 2]) if (outside(x, y, w, h) <= 0) expect(nearest(x, y)).toBeLessThan(20);
      for (let x = -w / 2; x <= w / 2; x += 9) for (let y = -h / 2; y <= h / 2; y += 9) if (outside(x, y, w, h) <= 0) expect(nearest(x, y), `${x} ${y}`).toBeLessThan(cover);
    }
  });

  it("lean exactly as the browser leans the card, and end flat on its rectangle", () => {
    expect(block).toContain(`perspective: ${PERSPECTIVE}px;`);
    const flat = leaning(0);
    for (const [x, y] of [[564, 210], [-564, 210], [0, 0], [12.5, -210]] as const) expect(flat(x, y)).toEqual({ x, y, scale: 1 });
    // The browser's own matrix at the furthest lean, as read from the page.
    const m = [0.970296, 0, 0.241922, -0.120961, 0.866025, 0.485148];
    const full = leaning(1);
    for (const [x, y] of [[564, 210], [-564, 210], [-564, -210], [564, -210]] as const) {
      const scale = PERSPECTIVE / (PERSPECTIVE - (m[2]! * x + m[5]! * y + TILT.z));
      const at = full(x, y);
      expect(at.x).toBeCloseTo((m[0]! * x + m[3]! * y) * scale, 1);
      expect(at.y).toBeCloseTo((m[1]! * x + m[4]! * y) * scale, 1);
    }
  });

  it("cover the card without leaving it, fly outward, and grow from one dot over the whole window", () => {
    const [w, h] = [1128, 421];
    const dots = makeCardDots(w, h);
    for (let i = 0; i < dots.count; i++) {
      expect(Math.abs(dots.places[i * 2]!)).toBeLessThanOrEqual(w / 2 - 5);
      expect(Math.abs(dots.places[i * 2 + 1]!)).toBeLessThanOrEqual(h / 2 - 5);
    }
    for (let x = -w / 2 + 24; x < w / 2 - 24; x += 13)
      for (let y = -h / 2 + 24; y < h / 2 - 24; y += 37) {
        let near = Infinity;
        for (let i = 0; i < dots.count; i++) near = Math.min(near, Math.hypot(dots.places[i * 2]! - x, dots.places[i * 2 + 1]! - y));
        expect(near, `${x} ${y}`).toBeLessThan(COVER(CARD_STEP));
      }
    const far = (list: Float32Array) => Array.from({ length: dots.count }, (_, i) => Math.hypot(list[i * 2]!, list[i * 2 + 1]!)).reduce((a, b) => a + b, 0) / dots.count;
    expect(far(dots.flown)).toBeGreaterThan(far(dots.places) * 1.4);
    for (const [vw, vh] of [[1024, 700], [1900, 910]] as const) expect(STAR * zoomTo(Math.hypot(vw, vh) / 2)).toBeGreaterThan(Math.hypot(vw, vh) / 2);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.assign(closing, CLOSING_START, { active: false, full: false });
  });

  it("end as a window of plain ink, the footer's own colour, and nothing else is drawn then", () => {
    const calls: string[] = [];
    const ctx = new Proxy({ fillStyle: "" } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : (...a: unknown[]) => void calls.push(`${String(k)} ${a.join()}`)) });
    const box = (top: number, height: number) => ({ left: 0, right: 1280, width: 1280, top, bottom: top + height, height });
    const queried: string[] = [];
    const node = (top: number, height: number) => ({ getBoundingClientRect: () => box(top, height), querySelectorAll: () => [] });
    vi.stubGlobal("document", { documentElement: {}, querySelector: (s: string) => (queried.push(s), s.includes("questions") ? node(0, 500) : s.includes("place") ? node(790, 420) : node(600, 800)) });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => " #151515" }));
    const layer = closingLayer();
    layer.measure(1280, 800, 800);
    const canvas = { width: 2560, height: 1600, getContext: () => ctx } as unknown as HTMLCanvasElement;
    Object.assign(closing, { show: 1, ride: 0.5 });
    layer.draw(canvas, 0);
    expect(queried).toEqual(["[data-questions]", "[data-closing-mode]", "[data-closing-stage]", "[data-closing-place]"]);
    expect(calls.filter((c) => c.startsWith("arc")).length).toBeGreaterThan(300);
    // Down through some states and back up: each is drawn exactly as before.
    const states = [{ gather: 0.4 }, { gather: 1 }, { gather: 1, merge: 0.6, lean: 0.8 }, { gather: 1, merge: 1, lean: 0.5, gone: 0.5 }, { gather: 1, merge: 1, gone: 1, swell: 1, burst: 0.4, zoom: 0.2 }];
    const drawn = (state: object) => {
      calls.length = 0;
      Object.assign(closing, CLOSING_START, { show: 1, ride: 1 }, state);
      layer.draw(canvas, 5);
      return calls.join("\n");
    };
    const down = states.map(drawn);
    expect([...states].reverse().map(drawn).reverse()).toEqual(down);
    expect(new Set(down).size).toBe(states.length);
    // Gathered, every dot is on the card's rectangle in the window: 190 to 610px down, its whole width.
    drawn({ gather: 1 });
    const middles = calls.filter((c) => c.startsWith("arc")).map((c) => c.slice(4).split(",").map(Number));
    expect(middles).toHaveLength(FIELD_COUNT);
    for (const [x, y] of middles) expect(x! > 0 && x! < 1280 && y! > 190 && y! < 610).toBe(true);
    for (const end of [{ zoom: 1 }, { zoom: 0.4, full: true }]) {
      calls.length = 0;
      Object.assign(closing, { gone: 1, swell: 1, burst: 1 }, end);
      layer.draw(canvas, 0);
      expect(calls.slice(-1)).toEqual(["fillRect 0,0,2560,1600"]);
      expect(calls.some((c) => c.startsWith("arc"))).toBe(false);
    }
    expect(read("site", "components", "site-layout.tsx")).toContain('"on-dark bg-ink text-on-dark", home && "home-footer"');
  });
});

describe("the closing card and the footer", () => {
  it("without motion are the ordinary closing band and footer: no stage, no layers, no reserve", () => {
    const still = html(<Closing band={<CtaBand pathname="/" />} words={<p>words</p>} />);
    expect(still).toBe(`<div data-closing-mode="still">${html(<CtaBand pathname="/" />)}</div>`);
  });

  it("float, bob and grow only as marked: slow, a few px, stopped when not held or on screen, and under the mouse", () => {
    expect(block.match(/Approved exception: [^(]*\(pending Ebin\)/g)).toHaveLength(2);
    expect(block.match(/animation:/g)).toHaveLength(2);
    expect(block.match(/@media \(prefers-reduced-motion: no-preference\) \{\s*(\.closing-float|\[data-on-screen\] \.footer-ask)/g)).toHaveLength(2);
    expect(block).toContain("animation: closing-wave 6s ease-in-out infinite paused;");
    expect(block).toMatch(/\[data-closing-held\] \.closing-hover:hover > \.closing-float \{\s*scale: 1\.03;\s*animation-play-state: paused;/);
    expect(block).toMatch(/\[data-on-screen\] \.footer-ask > div > \[data-slot="button"\] \{\s*animation: footer-bob 2\.4s cubic-bezier\(0\.37, 0, 0\.63, 1\) -0\.6s infinite;/);
    expect(block).toMatch(/:is\(:hover, :focus-visible, \[aria-expanded="true"\]\) \{\s*animation-play-state: paused;/);
    expect(motion).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|repeat:|yoyo/);
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|gradient/i);
  });

  it("the footer's button is ink on lime with a white edge, at least 52px high, and bobs 4px in all", () => {
    const rule = (selector: string) => {
      const at = block.indexOf(`\n  ${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return block.slice(at, block.indexOf("}", at));
    };
    const button = '.footer-ask > div > [data-slot="button"]';
    const look = rule(button);
    expect(look).toContain("background: var(--color-accent);");
    expect(look).toContain("color: var(--color-ink);");
    expect(look).toContain("border: 2px solid var(--color-canvas);");
    expect(rule(`${button}:hover`)).toContain("background: var(--color-accent-hover);");
    expect(rule(`${button}:focus-visible`)).toMatch(/outline: 3px solid var\(--color-accent\);\s*outline-offset: 4px;/);
    // The minimum height, which is also more than the 44px tap area.
    expect(Number(look.match(/height: (\d+)px/)![1])).toBeGreaterThanOrEqual(52);
    // About 1.2 times the ordinary button (46px high, 20px at the sides, 14.5px text).
    for (const [name, usual] of [["height", 46], ["padding-inline", 20], ["font-size", 14.5]] as const) {
      const times = Number(look.match(new RegExp(`${name}: ([\\d.]+)px`))![1]) / usual;
      expect(times, name).toBeGreaterThan(1.15);
      expect(times, name).toBeLessThan(1.25);
    }
    const bob = block.slice(block.indexOf("@keyframes footer-bob"));
    const moves = [...bob.matchAll(/translateY\((-?[\d.]+)px\)/g)].map((m) => Number(m[1]));
    expect(moves).toEqual([2, -2]);
    expect(Math.max(...moves) - Math.min(...moves)).toBeLessThanOrEqual(4);
    expect(block).toContain("Approved exception: footer button bob (pending Ebin). 2px up and 2px down, 2.4s a wave");
  });

  it("the home footer has every detail of the footer, once, with the button first, and adds nothing", () => {
    const [home, other] = [html(<SiteFooter home />), html(<SiteFooter />)];
    expect(text(home).sort()).toEqual(text(other).sort());
    expect(text(home)[0]).toBe("Ask a question");
    expect(text(home).filter((t) => t === "Ask a question")).toHaveLength(1);
    for (const l of FOOTER.flatMap((c) => c.links)) expect(home).toContain(`href="${l.to}"`);
    expect(home).toContain("© 2026 Merstra Foundation");
    expect(other).not.toMatch(/home-footer|footer-ask|data-home-footer/);
  });
});
