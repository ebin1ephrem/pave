import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closingLayer } from "@/site/motion/closing-dots";
import { Closing } from "./closing";
import { CARD_STEP, COVER, FIELD_COUNT, STAR, STEP, makeCardDots, makeField, zoomTo } from "./closing-geometry";
import { CLOSING_START, CORNER, DEPTHS, HEX, PART, SCREENS, closing, morph, outlines } from "./closing-passage";
import { CtaBand, FOOTER, SiteFooter } from "./site-layout";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const block = css.slice(css.indexOf("/* The home page's ending (src/site/components/closing.tsx)"), css.indexOf("/* The climb (src/site/components/climb.tsx)"));
const motion = read("site", "motion", "closing-motion.tsx");
const host = read("site", "components", "closing.tsx");
const html = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, "|").split("|").filter((t) => t.trim());

describe("the closing card's shapes", () => {
  it("are one outline at both ends, point for point: an upright hexagon, and exactly the card with its round corners", () => {
    for (const [w, h] of [[1128, 420.53], [937, 355.4]] as const) {
      const { hexagon, card } = outlines(w, h);
      expect(hexagon).toHaveLength(card.length);
      for (const [x, y] of hexagon) expect(Math.hypot(x - w / 2, y - h / 2)).toBeLessThanOrEqual(HEX + 1e-6);
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        expect(Math.min(...hexagon.map(([x, y]) => Math.hypot(x - w / 2 - HEX * Math.cos(a), y - h / 2 - HEX * Math.sin(a))))).toBeLessThan(1e-6);
      }
      const [xs, ys] = [card.map((p) => p[0]), card.map((p) => p[1])];
      expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((n) => +n.toFixed(6))).toEqual([0, w, 0, h]);
      // Every point is on the rounded rectangle.
      for (const [x, y] of card) {
        const [cx, cy] = [Math.abs(x - w / 2) - (w / 2 - CORNER), Math.abs(y - h / 2) - (h / 2 - CORNER)];
        expect(cx > 1e-6 && cy > 1e-6 ? Math.hypot(cx, cy) : Math.max(cx, cy)).toBeCloseTo(CORNER, 5);
      }
      // Both run the same way round, so no part of the outline ever crosses another.
      const turning = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => Math.atan2(y - h / 2, x - w / 2));
      for (const list of [turning(hexagon), turning(card)]) expect(list.filter((a, i) => i && a < list[i - 1]! - 1e-9).length).toBe(0);
    }
    expect(morph([[1, 2]], [[4, 2]])).toBe("polygon(calc(1.00px + 3.00px * var(--closing-open, 0)) calc(2.00px + 0.00px * var(--closing-open, 0)))");
  });

  it("the closing plays in order and fits its reserve; the card stands finished for a while", () => {
    expect(host).toContain(`h-[${SCREENS * 100}vh]`);
    for (const [from, to] of Object.values(PART)) expect([from >= 0, from < to, to < SCREENS]).toEqual([true, true, true]);
    const starts = (["merge", "open", "held", "swell", "burst", "zoom"] as const).map((name) => PART[name][0]);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(PART.held[0]).toBe(PART.open[1]);
    expect(PART.held[1] - PART.held[0]).toBeGreaterThanOrEqual(0.6);
    // The solid card is there before its dots go, and its own dots are under it before it fades.
    expect(PART.solid[1]).toBeLessThanOrEqual(PART.gone[0]);
    expect(PART.swell[1]).toBeLessThanOrEqual(PART.fade[0]);
    expect(DEPTHS).toHaveLength(3);
    // The stretch in which the window stays ink begins before the dots' own ends: no place on the page is in neither.
    expect(PART.zoom[1] + 0.05).toBeLessThan(SCREENS);
    expect(motion).toContain("((PART.zoom[1] + 0.05) / SCREENS) * reserve.offsetHeight");
    expect(motion).toContain("start: inked, endTrigger: footer,");
  });
});

describe("the ending's dots", () => {
  it("are a few hundred behind the questions, the same every time, and leave no gap in the full hexagon", () => {
    const field = makeField();
    expect(field.count).toBe(FIELD_COUNT);
    expect(FIELD_COUNT).toBeGreaterThan(300);
    expect(FIELD_COUNT).toBeLessThan(500);
    expect(makeField()).toEqual(field);
    expect(field.hexagon).toHaveLength(FIELD_COUNT * 2);
    for (const n of field.rest) expect(n >= 0 && n <= 1).toBe(true);
    for (const step of [STEP, CARD_STEP]) expect(COVER(step)).toBeGreaterThan(step / Math.sqrt(3));
    for (let i = 0; i < field.count; i++) expect(Math.hypot(field.hexagon[i * 2]!, field.hexagon[i * 2 + 1]!)).toBeLessThanOrEqual(HEX);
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
    const node = (top: number, height: number) => ({ getBoundingClientRect: () => box(top, height), offsetWidth: 1128, offsetHeight: 421, querySelectorAll: () => [] });
    vi.stubGlobal("document", { documentElement: {}, querySelector: (s: string) => (s.includes("questions") ? node(0, 500) : node(600, 800)) });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => " #151515" }));
    const layer = closingLayer();
    layer.measure(1280, 800);
    const canvas = { width: 2560, height: 1600, getContext: () => ctx } as unknown as HTMLCanvasElement;
    Object.assign(closing, { show: 1, ride: 0.5 });
    layer.draw(canvas, 0);
    expect(calls.filter((c) => c.startsWith("arc")).length).toBeGreaterThan(300);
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
    expect(block).toMatch(/\[data-on-screen\] \.footer-ask > div > \[data-slot="button"\] \{\s*animation: footer-bob 3\.5s ease-in-out infinite;/);
    expect(block).toMatch(/:is\(:hover, :focus-visible, \[aria-expanded="true"\]\) \{\s*animation-play-state: paused;/);
    expect(motion).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|repeat:|yoyo/);
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|gradient/i);
  });

  it("the home footer has every detail of the footer, once, with the button first, and adds nothing", () => {
    const [home, other] = [html(<SiteFooter home />), html(<SiteFooter />)];
    expect(text(home).sort()).toEqual(text(other).sort());
    expect(text(home)[0]).toBe("Ask a question");
    for (const l of FOOTER.flatMap((c) => c.links)) expect(home).toContain(`href="${l.to}"`);
    expect(home).toContain("© 2026 Merstra Foundation");
    expect(other).not.toMatch(/home-footer|footer-ask|data-home-footer/);
  });
});
