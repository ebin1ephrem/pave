import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DIMENSIONS } from "../../../framework/schema";
import { SHOW_FOOTER_PROFILE } from "@/site/config";
import { FOOTER_CHOOSER_LABEL, FOOTER_ROLES, type FooterRoleId } from "@/site/data/footer-copy";
import { CHART, EMPTY_PROFILE, FILLED, NAME, PIPS, REACH, RINGS, TILES, UNSET, type Profile, fillShape, place, ringPoints, withStage } from "./footer-start-geometry";
import { ProfileChart } from "./visuals";

const ROOT = join(__dirname, "..", "..", "..");
const read = (...p: string[]) => readFileSync(join(ROOT, "src", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const block = css.slice(css.indexOf("/* The home page's footer: its start"), css.indexOf("/* The climb (src/site/components/climb.tsx)"));
const rules = block.replace(/\/\*[\s\S]*?\*\//g, "");
const component = read("site", "components", "footer-start.tsx");
const geometry = read("site", "components", "footer-start-geometry.ts");
const copy = read("site", "data", "footer-copy.ts");
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

/** The footer's start with the switch as given. */
async function start(on: boolean, props: { defaultRole?: FooterRoleId; defaultProfile?: Profile } = {}) {
  vi.resetModules();
  vi.doMock("@/site/config", async (orig) => ({ ...(await orig<object>()), SHOW_FOOTER_PROFILE: on }));
  const { FooterStart } = await import("./footer-start");
  return renderToStaticMarkup(<MemoryRouter><FooterStart {...props} /></MemoryRouter>);
}
afterEach(() => {
  vi.doUnmock("@/site/config");
  vi.resetModules();
});

describe("the footer's nine tiles", () => {
  it("are eight that fill and one that stays open, the last, which leads where Book a demo does", async () => {
    expect([TILES, FILLED]).toEqual([9, 8]);
    const html = await start(false);
    const tiles = [...html.matchAll(/<(span|a)[^>]*class="footer-tile( footer-tile-open)?"[^>]*>/g)];
    expect(tiles.map((m) => m[1])).toEqual([...Array<string>(8).fill("span"), "a"]);
    expect(tiles.map((m) => Boolean(m[2]))).toEqual([...Array<boolean>(8).fill(false), true]);
    for (const m of tiles.slice(0, 8)) expect(m[0]).toContain('aria-hidden="true"');
    expect(tiles[8]![0]).toContain('aria-label="Book a demo"');
    expect(tiles[8]![0]).toContain('href="/demo"');
  });

  it("fill from the left, 120ms apart, easing out, once they are seen", async () => {
    const html = await start(false);
    expect([...html.matchAll(/style="--i:(\d)"/g)].map((m) => Number(m[1]))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(rules).toMatch(/\.footer-tile:not\(\.footer-tile-open\) \.footer-hex-fill \{\s*transition:\s*transform 420ms var\(--ease-out\) calc\(var\(--i\) \* 120ms\),\s*opacity 240ms var\(--ease-out\) calc\(var\(--i\) \* 120ms\);/);
    expect(rules).toMatch(/\.footer-tiles:not\(\[data-arrived\]\) \.footer-hex-fill \{\s*opacity: 0;/);
    expect(html).not.toContain("data-arrived");
    // Seen, never scrolled: the browser says when most of the row is in the window. It is told once.
    expect(component).toContain("if (entry!.intersectionRatio >= 0.6) setArrived(true);");
    expect(component).not.toContain("setArrived(false)");
  });

  it("pulse only on the ninth, softly, about 3s a wave, as marked, and only on screen", () => {
    expect(block).toContain("Approved exception: pulse on the last footer tile (pending Ebin)");
    expect([...rules.matchAll(/^\s*([^\n{]+) \{\s*animation: footer-pulse ([^;]+);/gm)].map((m) => [m[1], m[2]])).toEqual([
      ["[data-arrived][data-seen] .footer-tile-open .footer-hex-fill", "3s ease-in-out 1.4s infinite"],
    ]);
    // It waits for the eighth: its turn and its own 420ms.
    expect(1400).toBeGreaterThanOrEqual((FILLED - 1) * 120 + 420);
    expect(Number(rules.match(/@keyframes footer-pulse \{\s*50% \{\s*opacity: ([\d.]+);/)![1])).toBeLessThanOrEqual(0.3);
  });

  it("stand still with reduced motion: eight filled, the ninth open", () => {
    // Outside the motion queries nothing hides a fill but the ninth's, and nothing moves.
    let still = rules;
    for (let at = still.search(/@media[^{]*no-preference/); at >= 0; at = still.search(/@media[^{]*no-preference/)) {
      let [end, depth] = [still.indexOf("{", at), 0];
      do depth += still[end] === "{" ? 1 : still[end] === "}" ? -1 : 0;
      while (depth > 0 && ++end);
      still = still.slice(0, at) + still.slice(end + 1);
    }
    expect(still).not.toMatch(/animation:|transition/);
    expect([...still.matchAll(/([^\n{}]+) \{\s*opacity: 0;/g)].map((m) => m[1]!.trim())).toEqual([".footer-tile-open .footer-hex-fill"]);
  });

  it("stand in two rows of five and four on phones, each at least 44px, and clear of the back-to-top button at 320px", () => {
    const tile = Number(rules.match(/--tile: (\d+)px;/)![1]);
    expect(rules).toContain("width: calc(5 * var(--tile) + 4 * 6px);");
    expect(tile).toBeGreaterThanOrEqual(44);
    // The button is 44px wide, 16px from the window's edge.
    const lastEnds = 160 + (4 * tile + 3 * 6) / 2;
    expect(lastEnds).toBeLessThanOrEqual(320 - 16 - 44);
    expect(160 + Number(rules.match(/> \[data-slot="button"\] \{\s*width: (\d+)px;/)![1]) / 2).toBeLessThanOrEqual(320 - 16 - 44);
  });
});

describe("the footer's two buttons", () => {
  it("are Book a demo, to the demo page as on the closing card, and Ask a question, which opens its form as before", async () => {
    const html = await start(false);
    const group = html.slice(html.indexOf('class="footer-actions"'));
    expect(group).toMatch(/<a[^>]*href="\/demo"[^>]*>Book a demo /);
    expect(group).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Ask a question<\/button>/);
    expect(count(group, /data-slot="button"/g)).toBe(2);
    expect(component).toContain("<FooterQuestionForm />");
    expect(html).not.toContain("data-primary");
  });
});

describe("who are you, and a profile of one's own", () => {
  it("is switched off, and then nothing of it is in the page", async () => {
    expect(SHOW_FOOTER_PROFILE).toBe(false);
    const html = await start(false, { defaultRole: "founder" });
    expect(html).not.toMatch(/radio|footer-chooser|footer-chip|footer-profile|footer-pip|data-primary/);
    for (const { label } of FOOTER_ROLES) expect(html).not.toContain(label);
  });

  it("switched on, has three chips in one radio group, none chosen, and no profile yet", async () => {
    const html = await start(true);
    expect(html).toContain(`role="radiogroup" aria-label="${FOOTER_CHOOSER_LABEL}"`);
    expect(count(html, /class="footer-chip"/g)).toBe(3);
    for (const { label } of FOOTER_ROLES) expect(html).toContain(`${label}</label>`);
    expect(html).not.toMatch(/checked|footer-profile|data-primary/);
  });

  it.each([["founder", "ask"], ["program", "book"], ["funder", "book"]] as const)("for %s makes %s the lime button and shows the profile", async (role, primary) => {
    const html = await start(true, { defaultRole: role });
    expect(html).toContain(`<div class="footer-start" data-primary="${primary}">`);
    expect(count(html, /checked=""/g)).toBe(1);
    expect(html).toMatch(new RegExp(`value="${role}"[^>]*checked=""|checked=""[^>]*value="${role}"`));
    expect(html).toContain('class="footer-profile"');
    expect(rules).toMatch(/:is\(\[data-primary="ask"\] \.footer-actions, \[data-primary="book"\] \.footer-actions > div\) > \[data-slot="button"\]:hover \{\s*background: transparent;\s*color: var\(--color-on-dark\);/);
  });

  it("has six rows of nine pips, named by the site's six dimensions, numbers only", async () => {
    const html = await start(true, { defaultRole: "funder", defaultProfile: [3, 0, 0, 0, 0, 9] });
    const rows = html.split('class="footer-row"').slice(1);
    expect(rows).toHaveLength(6);
    rows.forEach((row, i) => {
      expect(row).toContain(`class="footer-row-name">${DIMENSIONS[i]!.name}</span>`);
      expect([...row.matchAll(/<span>([^<]*)<\/span><\/label>/g)].map((m) => m[1])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    });
    expect(rows.map((row) => count(row, /data-on=""/g))).toEqual([3, 0, 0, 0, 0, 9]);
    expect(rows.map((row) => count(row, /checked=""/g))).toEqual([1, 0, 0, 0, 0, 1]);
    // Its words are the dimensions' names and the numbers, nothing else.
    const words = html.slice(html.indexOf('class="footer-profile"') - 5).replace(/<[^>]+>/g, "|").split("|").filter((t) => t.trim());
    const known = DIMENSIONS.flatMap((d) => [d.name, ...d.name.split(" ")]);
    for (const w of words) expect(known.includes(w) || /^[1-9]$/.test(w), w).toBe(true);
    expect(component).toContain("Numbers only, no stage wording: pending Ebin");
  });

  it("works from the keyboard as the browser's own radio groups do: one name to a group, no key or pointer handling", async () => {
    const html = await start(true, { defaultRole: "founder" });
    const names = [...html.matchAll(/<input type="radio"[^>]*?name="([^"]+)"/g)].map((m) => m[1]!);
    expect(names).toHaveLength(3 + 6 * 9);
    expect(new Set(names).size).toBe(7);
    // In the page and reachable: hidden from sight only.
    expect(count(html, /<input type="radio" class="sr-only"/g)).toBe(names.length);
    expect(html).not.toMatch(/<input[^>]*(tabindex="-1"|disabled="")/i);
    expect(component).not.toMatch(/onKey|onMouse|onPointer|onTouch|onClick|addEventListener/);
    expect(rules).toMatch(/:is\(\.footer-chip, \.footer-pip\):has\(:focus-visible\) \{\s*outline: 3px solid/);
  });

  it("fills the hexagon to each setting, easing only where motion is wanted", async () => {
    const corners = (p: Profile) => [...fillShape(p).matchAll(/([\d.]+)% ([\d.]+)%/g)].map((m) => Math.hypot((Number(m[1]) / 100) * CHART - CHART / 2, (Number(m[2]) / 100) * CHART - CHART / 2));
    for (const stage of PIPS) for (const d of corners(Array<number>(6).fill(stage))) expect(d).toBeCloseTo((stage / 9) * REACH, 0);
    const some = corners([9, 0, 1, 0, 5, 0]);
    [9, UNSET, 1, UNSET, 5, UNSET].forEach((v, i) => expect(some[i]).toBeCloseTo((v / 9) * REACH, 0));
    const html = await start(true, { defaultRole: "founder", defaultProfile: [4, 5, 6, 7, 8, 9] });
    expect(html).toContain(`style="clip-path:${fillShape([4, 5, 6, 7, 8, 9])}"`);
    expect(rules).toMatch(/@media screen and \(prefers-reduced-motion: no-preference\) \{\s*\.footer-chart-fill \{\s*transition: clip-path \d+ms var\(--ease-out\);/);
  });

  it("sets one dimension at a time, to a stage from 1 to 9 only", () => {
    expect(withStage(EMPTY_PROFILE, 2, 5)).toEqual([0, 0, 5, 0, 0, 0]);
    expect(withStage([1, 2, 3, 4, 5, 6], 0, 9)).toEqual([9, 2, 3, 4, 5, 6]);
    for (const bad of [0, 10, 2.5, NaN]) expect(withStage(EMPTY_PROFILE, 0, bad)).toBe(EMPTY_PROFILE);
    expect(withStage(EMPTY_PROFILE, 6, 3)).toBe(EMPTY_PROFILE);
  });

  it("is the site's own profile drawing: the same rings, spokes and shape", () => {
    const chart = renderToStaticMarkup(<ProfileChart benchmark={[1, 1, 1, 1, 1, 1]} endline={[2, 3, 4, 5, 6, 7]} size={CHART} />);
    const numbers = (s: string) => s.split(/[ ,]+/).map(Number);
    const polygons = [...chart.matchAll(/<polygon points="([^"]+)"/g)].map((m) => numbers(m[1]!));
    RINGS.forEach((ring, n) => numbers(ringPoints(ring)).forEach((v, i) => expect(v).toBeCloseTo(polygons[n]![i]!, 1)));
    [2, 3, 4, 5, 6, 7].forEach((v, i) => {
      expect(place(i, v).x).toBeCloseTo(polygons[4]![i * 2]!, 1);
      expect(place(i, v).y).toBeCloseTo(polygons[4]![i * 2 + 1]!, 1);
    });
    expect(NAME).toBeGreaterThan(9);
  });
});

describe("the footer's start keeps to the site's rules", () => {
  it("stores nothing, sends nothing and follows no pointer", () => {
    for (const source of [component, geometry, copy]) {
      expect(source).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|gtag|dataLayer|postMessage|supabase|history\.|location\./i);
      expect(source).not.toMatch(/(mouse|pointer|touch)(move|over|out)|scrollY|requestAnimationFrame|setTimeout|setInterval/i);
    }
  });

  it("takes every colour from a token, and has no text under 12px", () => {
    for (const source of [component, geometry, rules]) expect(source).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    for (const m of rules.matchAll(/font-size: ([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
    // The chart's names, in its own units: 340px wide at most, and 280px in the narrowest window.
    const names = Number(rules.match(/\.footer-chart text \{[^}]*font-size: ([\d.]+)px/)![1]);
    expect((names * 280) / CHART).toBeGreaterThanOrEqual(12);
    expect(rules).not.toMatch(/filter|overflow: hidden/);
  });

  it("has its new words in footer-copy.ts only, each marked as pending", () => {
    for (const words of [...FOOTER_ROLES.map((r) => r.label), FOOTER_CHOOSER_LABEL]) {
      expect(copy.split("\n").find((l) => l.includes(`"${words}"`)), words).toMatch(/\/\/ pending Ebin$/);
      expect(component, words).not.toContain(words);
      expect(geometry, words).not.toContain(words);
    }
    const users = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return users(p);
        return /\.tsx?$/.test(name) && !/\.test\./.test(name) && readFileSync(p, "utf8").includes('from "@/site/data/footer-copy"') ? [name] : [];
      });
    expect(users(join(ROOT, "src"))).toEqual(["footer-start.tsx"]);
  });

  it("stays clear of a phone's home bar", () => {
    expect(read("site", "home-touch.css")).toMatch(/\.home-footer \{\s*padding-bottom: env\(safe-area-inset-bottom\);/);
  });
});
