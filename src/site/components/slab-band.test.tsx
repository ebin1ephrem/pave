import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAWN_ATTR, startHeroFlow } from "@/site/motion/hero-flow";
import About from "@/site/pages/about";
import Accessibility from "@/site/pages/accessibility";
import Demo from "@/site/pages/demo";
import Faq from "@/site/pages/faq";
import Framework from "@/site/pages/framework";
import Home from "@/site/pages/home";
import Legal from "@/site/pages/legal";
import Pricing from "@/site/pages/pricing";
import PrivacyRequest from "@/site/pages/privacy-request";
import Product from "@/site/pages/product";
import Unsubscribe from "@/site/pages/unsubscribe";
import Who from "@/site/pages/who";
import { BAND_COUNT, COUNT, MARGIN, bandCount, bandPlace, flow, inBand, makeSlab, makeSlabs } from "./hero-field-geometry";
import { PageHero } from "./page-hero";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const rel = (p: string) => relative(SRC, p).replaceAll("\\", "/");
const css = read(join(SRC, "index.css"));
const bandCss = css.slice(css.indexOf("/* Slab band (src/site/components/slab-band.tsx)"), css.indexOf("/* On wide screens the hero fills the window"));

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(createElement(MemoryRouter, null, el));
const bands = (page: string) => [...page.matchAll(/data-slab-band="(\w+)"/g)].map((m) => m[1]);

describe("The slab band (every public page but the home page)", () => {
  it("is behind the title once on each page, lower on the legal ones, and not on the home page", () => {
    for (const [name, page] of Object.entries({ About, Demo, Faq, Framework, Pricing, Product, Unsubscribe, Who })) expect(bands(html(createElement(page as () => JSX.Element))), name).toEqual(["page"]);
    for (const page of [createElement(Accessibility), createElement(PrivacyRequest), createElement(Legal, { kind: "privacy" }), createElement(Legal, { kind: "terms" })]) expect(bands(html(page))).toEqual(["legal"]);
    expect(bands(html(createElement(Home)))).toEqual([]);
  });

  it("is hidden from assistive technology, holds no words, and stands beside the one h1", () => {
    const top = html(createElement(PageHero, { eyebrow: "Eyebrow", title: "Title", lede: "Lede" }));
    expect(top).toContain('<div aria-hidden="true" class="slab-band" data-slab-band="page"><canvas class="hero-field"></canvas></div><h1');
    expect(top.match(/<h1/g)).toHaveLength(1);
    // The band is behind the words inside the header, and the words are found by the drawing.
    expect(top).toMatch(/^<header class="relative isolate overflow-hidden/);
    expect(top).toContain('data-hero-words=""');
    // Over a moving layer the small words are ink-soft: 9.7:1 on the page's white.
    expect(top).toMatch(/<p class="eyebrow text-\[12px\] text-ink-soft">/);
    expect(top).toMatch(/<p class="lede[^"]*text-ink-soft">/);
  });

  it("is 220px high, 140 on phones and 120 on legal pages, takes no room, and fades at its top and foot", () => {
    expect(bandCss).toMatch(/\.slab-band \{[^}]*position: absolute;[^}]*z-index: -1;[^}]*height: 140px;[^}]*pointer-events: none;/);
    expect(bandCss).toMatch(/\[data-slab-band="legal"\] \{\s*height: 120px;/);
    expect(bandCss).toMatch(/@media \(min-width: 768px\) \{\s*\.slab-band\[data-slab-band="page"\] \{\s*height: 220px;/);
    const fade = "linear-gradient(to bottom, transparent, black 30%, black 70%, transparent);";
    expect(bandCss).toContain(`-webkit-mask-image: ${fade}`);
    expect(bandCss).toContain(`\n    mask-image: ${fade}`);
    expect(bandCss).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|animation|infinite/i);
    for (const f of ["slab-band.tsx", "page-hero.tsx"]) expect(read(join(__dirname, f)), f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it("has 60 slabs, 36 on phones and touch, exactly one in six lime, spread over its whole height", () => {
    expect([bandCount(1280, false), bandCount(767, false), bandCount(1280, true)]).toEqual([60, 36, 36]);
    expect(BAND_COUNT.small / BAND_COUNT.wide).toBeCloseTo(COUNT.small / COUNT.wide, 6);
    for (const n of [60, 36]) {
      const slabs = makeSlabs(n).map(inBand);
      expect(slabs.filter((s) => s.lime)).toHaveLength(n / 6);
      // Still the same ones once they have crossed and come back.
      for (const s of slabs) expect(inBand(makeSlab(s.id, 1, 1)).lime).toBe(s.lime);
      const ys = slabs.map((s) => bandPlace(s, 1280, 220).y);
      expect(Math.min(...ys)).toBeLessThan(22);
      expect(Math.max(...ys)).toBeGreaterThan(198);
    }
    // The hero's own drift: right to left, from outside one edge to outside the other, level all the way.
    const s = { ...makeSlabs(1)[0]!, x: 0.5, y: 0.5 };
    expect(bandPlace(flow(s, 0.05), 1280, 220).x).toBeLessThan(bandPlace(s, 1280, 220).x);
    expect(bandPlace(flow(s, 0.05), 1280, 220).y).toBe(110);
    expect([bandPlace({ x: 0, y: 0 }, 1280, 220).x, bandPlace({ x: 1, y: 0 }, 1280, 220).x]).toEqual([-MARGIN, 1280 + MARGIN]);
  });

  it("leaves no page wider than its window: the legal tables scroll in their own box, and the unseen header pill is no wider", () => {
    expect(read(join(SRC, "site", "pages", "legal.tsx"))).toContain("grid max-w-[72ch] grid-cols-[minmax(0,1fr)]");
    expect(css).toMatch(/\.site:not\(\[data-home\]\) \{\s*--pill-from: 1;/);
    // The home page's own pill is as it was.
    expect(css).toContain("transform: scale(var(--pill-from, 1.03), 1.2);");
  });

  it("lands on a #target again once a newly opened page has its held scenes' height", () => {
    const layout = read(join(__dirname, "site-layout.tsx"));
    expect(layout).toMatch(/goToAnchor\(el, \{ smooth: samePage \}\);[\s\S]{0,260}if \(!samePage\) queueMicrotask\(\(\) => el\.isConnected && goToAnchor\(el, \{ smooth: false \}\)\);\s*return;/);
  });

  // A stand-in browser: enough to run the real drawing and see what it starts and stops.
  function browser(touch: boolean) {
    const listeners: string[] = [];
    const target = (name: string) => ({
      addEventListener: (type: string) => void listeners.push(`${name}:${type}`),
      removeEventListener: (type: string) => {
        const i = listeners.indexOf(`${name}:${type}`);
        if (i >= 0) listeners.splice(i, 1);
      },
    });
    const box = { left: 0, top: 0, right: 1280, bottom: 220, width: 1280, height: 220 };
    let clears = 0;
    let asked = "";
    let frames: ((t: number) => void)[] = [];
    let see: (on: boolean) => void = () => undefined;
    const ctx = new Proxy({ fillStyle: "" } as Record<string, unknown>, {
      get: (t, k) => (k === "clearRect" ? () => clears++ : k === "createLinearGradient" ? () => ({ addColorStop: () => undefined }) : k in t ? t[k as string] : () => undefined),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
    const attrs: Record<string, string> = {};
    const canvas = { getContext: () => ctx, getBoundingClientRect: () => box, setAttribute: (k: string, v: string) => (attrs[k] = v) } as unknown as HTMLCanvasElement;
    const band = { ...target("band"), getBoundingClientRect: () => box, querySelectorAll: () => { throw new Error("the band has no words in it"); } } as unknown as HTMLElement;
    const words = { ...target("words"), querySelectorAll: (q: string) => ((asked = q), []) } as unknown as HTMLElement;
    const doc = { ...target("document"), hidden: false, documentElement: { append: () => undefined }, createElement: () => ({ style: {}, offsetHeight: 780, remove: () => undefined }) };
    vi.stubGlobal("window", { devicePixelRatio: 3, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: touch }) });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (n: string) => new RegExp(`${n}: (#\\w+);`).exec(css)![1] }));
    vi.stubGlobal("requestAnimationFrame", (fn: (t: number) => void) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(fn: (e: { isIntersecting: boolean }[]) => void) {
        see = (on) => fn([{ isIntersecting: on }]);
      }
      observe() {}
      disconnect() {}
    });
    const run = (at: number) => {
      const now = frames;
      frames = [];
      now.forEach((f) => f(at));
    };
    return { canvas, band, words, listeners, attrs, run, clears: () => clears, asked: () => asked, see: (on: boolean) => see(on), waiting: () => frames.length };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("never listens to the pointer, even asked to, and runs only while on screen", () => {
    const b = browser(false);
    const stop = startHeroFlow(b.canvas, b.band, { motion: true, pointer: true, band: { words: b.words } });
    expect(b.listeners).toEqual(["document:visibilitychange"]);
    expect(b.asked()).toContain("[data-hero-words]");
    expect([b.canvas.width, b.canvas.height]).toEqual([2560, 440]);
    expect(b.waiting()).toBe(0);
    b.see(true);
    expect(b.waiting()).toBe(1);
    b.see(false);
    expect(b.waiting()).toBe(0);
    stop();
    expect(b.listeners).toEqual([]);
  });

  it("draws one still picture under reduced motion", () => {
    const b = browser(false);
    startHeroFlow(b.canvas, b.band, { motion: false, pointer: false, band: { words: b.words } });
    b.see(true);
    expect([b.waiting(), b.clears(), b.attrs[DRAWN_ATTR]]).toEqual([0, 1, "still"]);
    expect(b.listeners).toEqual([]);
  });

  it("is never reached from the app: not from any file outside the public site", () => {
    const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    const imports = (file: string) =>
      [...strip(read(file)).matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)].flatMap(([, s]) => {
        if (!s!.startsWith(".") && !s!.startsWith("@/")) return [];
        const base = s!.startsWith("@/") ? join(SRC, s!.slice(2)) : resolve(dirname(file), s!);
        return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].filter((c) => existsSync(c) && statSync(c).isFile()).slice(0, 1);
      });
    const reach = (starts: string[]) => {
      const seen = new Set<string>();
      const stack = [...starts];
      while (stack.length) {
        const f = stack.pop()!;
        if (seen.has(f)) continue;
        seen.add(f);
        if (/\.tsx?$/.test(f)) stack.push(...imports(f));
      }
      return [...seen].map(rel);
    };
    const app = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return rel(p) === "site" ? [] : app(p);
        return /\.tsx?$/.test(n) && !/\.test\./.test(n) && !["App.tsx", "main.tsx"].includes(rel(p)) ? [p] : [];
      });
    const reached = reach(app(SRC));
    // The guard and sign-in do use the site's primitives, which is why the page top is not in them.
    expect(reached).toContain("site/components/primitives.tsx");
    for (const f of ["site/components/page-hero.tsx", "site/components/slab-band.tsx", "site/components/hero-field.tsx", "site/motion/hero-flow.ts"]) expect(reached).not.toContain(f);
    // On the public pages the drawing is fetched later, never with the page.
    const about = reach([join(SRC, "site", "pages", "about.tsx")]);
    expect(about).toContain("site/components/slab-band.tsx");
    expect(about).not.toContain("site/motion/hero-flow.ts");
  });
});
