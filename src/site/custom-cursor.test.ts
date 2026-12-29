import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CursorView, SiteCursor } from "./components/site-cursor";
import {
  CURSOR_ATTR,
  DISABLED_SELECTOR,
  FIELD_SELECTOR,
  FINE_POINTER_QUERY,
  HIDDEN,
  INTERACTIVE_SELECTOR,
  cursorModeFor,
  nextCursor,
  type CursorState,
} from "./cursor";

const SRC = join(__dirname, "..");
const css = readFileSync(join(__dirname, "custom-cursor.css"), "utf8");
const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
const component = readFileSync(join(__dirname, "components", "site-cursor.tsx"), "utf8");
const logic = readFileSync(join(__dirname, "cursor.ts"), "utf8");

/** The two @media blocks (fine pointer, reduced motion), and what sits outside them. */
function mediaBlocks(text: string): { condition: string; body: string; whole: string }[] {
  const out: { condition: string; body: string; whole: string }[] = [];
  let i = 0;
  while ((i = text.indexOf("@media", i)) !== -1) {
    const open = text.indexOf("{", i);
    let depth = 1;
    let j = open + 1;
    for (; depth > 0; j++) depth += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0;
    out.push({ condition: text.slice(i + 6, open).trim(), body: text.slice(open + 1, j - 1), whole: text.slice(i, j) });
    i = j;
  }
  return out;
}
const blocks = mediaBlocks(rules);
const fineBlock = blocks.find((b) => b.condition.includes("pointer: fine"));
const reducedBlock = blocks.find((b) => b.condition.includes("prefers-reduced-motion: reduce"));
const inside = fineBlock?.body ?? "";
const reduced = reducedBlock?.body ?? "";
const outside = blocks.reduce((t, b) => t.replace(b.whole, ""), rules);

/** The declarations of the first rule whose selector is exactly `selector`. */
function declarationsOf(selector: string): string {
  for (const m of inside.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] ?? "").trim() === selector) return m[2] ?? "";
  }
  return "";
}
function ms(value: string): number[] {
  return [...value.matchAll(/(\d+)ms/g)].map((m) => Number(m[1]));
}

const DOT_URL = /url\("(data:image\/svg\+xml,[^"]+)"\)/g;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

/** A stand-in element: `closest` answers from the selectors it "matches". */
function el(matches: (selector: string) => boolean) {
  return { closest: (selector: string) => (matches(selector) ? {} : null) };
}

describe("custom cursor: when it is on", () => {
  it("is all inside a fine-pointer block, apart from switching transitions off for reduced motion", () => {
    expect(blocks).toHaveLength(2);
    expect(outside.trim()).toBe("");
  });

  it("is off for touch, pens, coarse pointers and screens with no hover", () => {
    expect(fineBlock?.condition).toBe("(hover: hover) and (pointer: fine)");
    expect(FINE_POINTER_QUERY).toBe("(hover: hover) and (pointer: fine)");
    expect(component).toContain("window.matchMedia(FINE_POINTER_QUERY)");
  });

  it("renders nothing until it knows the pointer is fine (so never on the server or on touch)", () => {
    expect(renderToStaticMarkup(createElement(SiteCursor))).toBe("");
  });

  it("is on the public site only: mounted in SiteLayout and nowhere else", () => {
    const users = sources(SRC).filter((p) => /<SiteCursor\b/.test(readFileSync(p, "utf8")));
    expect(users.map((p) => p.replace(/\\/g, "/").split("/src/")[1])).toEqual(["site/components/site-layout.tsx"]);
  });

  it("puts the system cursor back when it unmounts (for example on going into the app)", () => {
    expect(component).toMatch(/return \(\) => \{[\s\S]*html\.removeAttribute\(CURSOR_ATTR\);\s*\};/);
  });
});

describe("custom cursor: the system cursor stays as the fallback", () => {
  const ruleFor = (cursor: string) => inside.match(new RegExp(`([^{}]+)\\{\\s*cursor: ${cursor};\\s*\\}`))?.[1] ?? "";

  it("keeps the CSS dot, the hand on links and buttons and the text cursor in fields", () => {
    const hand = ruleFor("pointer");
    for (const s of ["a[href]", "button", "select", "summary", '[role="button"]', '[type="checkbox"]', '[type="submit"]']) expect(hand).toContain(s);
    const text = ruleFor("text");
    for (const s of ["textarea", "input:not([type])", '[type="text"]', '[type="email"]']) expect(text).toContain(s);
    expect(inside).toMatch(/\.site \{\s*cursor:\s*url\("data:image\/svg\+xml,[^"]+"\)\s*10 10,\s*auto;/);
  });

  it("hides the system cursor only once the drawn one is showing", () => {
    expect(CURSOR_ATTR).toBe("data-site-cursor");
    expect(inside).toMatch(/html\[data-site-cursor="on"\],\s*html\[data-site-cursor="on"\] \*:not\([^{]+\) \{\s*cursor: none !important;\s*\}/);
    // The attribute is set only after a mouse move has made the drawn cursor shown.
    expect(component).toContain('if (next.shown) html.setAttribute(CURSOR_ATTR, "on");');
  });

  it("never hides the system cursor in fields or anything inside them (input, textarea, select, contenteditable)", () => {
    const fields = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
    expect(FIELD_SELECTOR).toBe(fields);
    const hide = inside.match(/html\[data-site-cursor="on"\] \*:not\((.+)\) \{\s*cursor: none !important;/)?.[1] ?? "";
    expect(hide).toBe(`:is(${fields}), :is(${fields}) *`);
    // The fields' own system cursors (the text cursor in text fields) are still set by the fallback rules.
    expect(inside).toMatch(/\.site :where\(textarea, \[contenteditable\]:not\(\[contenteditable="false"\]\), input:not\(\[type\]\)[^{]*\{\s*cursor: text;/);
  });

  it("draws neither dot nor ring over a field, even inside a link or button", () => {
    for (const field of ["input", "textarea", "select", '[contenteditable]:not([contenteditable="false"])']) {
      expect(FIELD_SELECTOR).toContain(field);
      expect(INTERACTIVE_SELECTOR).not.toMatch(new RegExp(`(^|, )${field.replace(/[[\]()]/g, "\\$&")}`));
    }
    expect(cursorModeFor(el((s) => s === FIELD_SELECTOR))).toBe("off");
    expect(cursorModeFor(el((s) => s === FIELD_SELECTOR || s === INTERACTIVE_SELECTOR))).toBe("off");
    expect(renderToStaticMarkup(createElement(CursorView, { shown: true, mode: "off" }))).toMatch(/data-shown="false"[\s\S]*data-on="false"/);
  });

  it("keeps the system 'not allowed' on disabled controls, where the drawn cursor steps aside", () => {
    expect(inside).toMatch(/html\[data-site-cursor="on"\] :is\(:disabled, \[aria-disabled="true"\]\)[^{]*\{\s*cursor: not-allowed !important;/);
    expect(cursorModeFor(el((s) => s === DISABLED_SELECTOR))).toBe("off");
    expect(renderToStaticMarkup(createElement(CursorView, { shown: true, mode: "off" }))).toContain('data-shown="false"');
  });
});

describe("custom cursor: the dot", () => {
  it("is drawn with exactly the same image and centre as the CSS cursor", () => {
    const urls = [...inside.matchAll(DOT_URL)].map((m) => m[1]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toBe(urls[1]);
    expect(urls[0]).toContain("r='4.5' fill='%23151515' stroke='%23ffffff' stroke-width='2'");
    const dot = declarationsOf(".site-cursor-dot");
    expect(dot).toContain("top: -10px;");
    expect(dot).toContain("left: -10px;");
    expect(dot).toContain("width: 20px;");
    expect(dot).toContain("height: 20px;");
  });

  it("has no transition or animation of its own", () => {
    expect(declarationsOf(".site-cursor-dot")).not.toMatch(/transition|animation|transform/);
  });
});

describe("custom cursor: the ring", () => {
  const ring = declarationsOf(".site-cursor-ring");
  const on = declarationsOf('.site-cursor-ring[data-on="true"]');

  it("is a 32px circle with a 2px accent border, centred on the dot, with a clear middle", () => {
    for (const d of ["width: 32px;", "height: 32px;", "top: -16px;", "left: -16px;", "box-sizing: border-box;", "border: 2px solid var(--color-accent);", "border-radius: 50%;", "background: transparent;"]) {
      expect(ring).toContain(d);
    }
  });

  it("has at most one faint halo, in the accent, set by one variable that can be turned off", () => {
    expect(ring).toContain("box-shadow: var(--cursor-ring-edge), var(--cursor-ring-halo);");
    const halo = inside.match(/--cursor-ring-halo:\s*([^;]+);/)?.[1] ?? "";
    expect(halo).toMatch(/^0 0 (\d+)px color-mix\(in srgb, var\(--color-accent\) (\d+)%, transparent\)$/);
    const [, blur, alpha] = halo.match(/0 0 (\d+)px .* (\d+)%/) ?? [];
    expect(Number(blur)).toBeLessThanOrEqual(8);
    expect(Number(alpha)).toBeLessThanOrEqual(25);
    expect((rules.match(/box-shadow/g) ?? []).length).toBe(1);
    expect(rules).not.toMatch(/gradient|filter|blur\(|drop-shadow|text-shadow|@keyframes|animation|infinite/);
  });

  it("has a thin ink line around the lime, so it shows on light surfaces too", () => {
    expect(inside).toContain("--cursor-ring-edge: 0 0 0 1px var(--color-ink);");
  });

  it("enters from 0.6 to 1 with a small overshoot, and leaves back to 0.6, never longer than 250ms", () => {
    expect(ring).toContain("opacity: 0;");
    expect(ring).toContain("transform: scale(0.6);");
    expect(on).toContain("opacity: 1;");
    expect(on).toContain("transform: scale(1);");
    expect(ms(ring)).toEqual([150, 150]);
    expect(on).toMatch(/opacity 150ms ease-out/);
    expect(on).toMatch(/transform 220ms cubic-bezier\(0\.34, 1\.85, 0\.64, 1\)/);
    for (const t of [...ms(ring), ...ms(on)]) expect(t).toBeLessThanOrEqual(250);
  });

  it("shows over links, buttons, summaries, labels and anything with a pointer cursor", () => {
    for (const s of ["a[href]", "button", '[role="button"]', "summary", "label[for]", '[class*="cursor-pointer"]', '[style*="cursor: pointer"]']) {
      expect(INTERACTIVE_SELECTOR).toContain(s);
    }
    expect(cursorModeFor(el((s) => s === INTERACTIVE_SELECTOR))).toBe("ring");
    expect(cursorModeFor(el(() => false))).toBe("dot");
    expect(cursorModeFor(null)).toBe("dot");
  });

  it("is drawn only in ring mode", () => {
    expect(renderToStaticMarkup(createElement(CursorView, { shown: true, mode: "ring" }))).toContain('data-on="true"');
    expect(renderToStaticMarkup(createElement(CursorView, { shown: true, mode: "dot" }))).toContain('data-on="false"');
  });
});

describe("custom cursor: fading in and out with the pointer", () => {
  const shown: CursorState = { shown: true, mode: "dot" };

  it("fades the whole cursor in and out over 200ms", () => {
    expect(declarationsOf(".site-cursor")).toContain("opacity: 0;");
    expect(declarationsOf(".site-cursor")).toContain("transition: opacity 200ms ease-out;");
    expect(declarationsOf('.site-cursor[data-shown="true"]')).toContain("opacity: 1;");
  });

  it("starts hidden and appears on the first mouse move, so it never pops in", () => {
    expect(HIDDEN.shown).toBe(false);
    expect(renderToStaticMarkup(createElement(CursorView, HIDDEN))).toContain('data-shown="false"');
    expect(nextCursor(HIDDEN, { type: "move", pointerType: "mouse", mode: "dot" })).toEqual(shown);
  });

  it("hides when the pointer leaves the window, and comes back when it returns", () => {
    const left = nextCursor(shown, { type: "leave" });
    expect(left.shown).toBe(false);
    expect(nextCursor(left, { type: "move", pointerType: "mouse", mode: "ring" })).toEqual({ shown: true, mode: "ring" });
    expect(component).toMatch(/if \(!e\.relatedTarget\) apply\(\{ type: "leave" \}\)/);
  });

  it("hides for touch and pens, which keep their own cursor", () => {
    expect(nextCursor(shown, { type: "move", pointerType: "touch", mode: "dot" })).toEqual(HIDDEN);
    expect(nextCursor(shown, { type: "move", pointerType: "pen", mode: "dot" })).toEqual(HIDDEN);
    expect(nextCursor(shown, { type: "touch" })).toEqual(HIDDEN);
  });

  it("keeps the same state object when nothing changes, so a move does not re-render", () => {
    expect(nextCursor(shown, { type: "move", pointerType: "mouse", mode: "dot" })).toBe(shown);
  });
});

describe("custom cursor: reduced motion", () => {
  it("switches every transition off, so the cursor and ring appear and disappear at once", () => {
    expect(reducedBlock?.condition).toBe("(prefers-reduced-motion: reduce)");
    expect(reduced).toMatch(/\.site-cursor,\s*\.site-cursor-ring,\s*\.site-cursor-ring\[data-on="true"\] \{\s*transition: none;\s*\}/);
  });

  it("has nothing animated anywhere that the reduced-motion block does not cover", () => {
    const animated = [...inside.matchAll(/([^{}]+)\{[^{}]*transition:/g)].map((m) => (m[1] ?? "").trim());
    expect(animated.sort()).toEqual([".site-cursor", ".site-cursor-ring", '.site-cursor-ring[data-on="true"]']);
  });
});

describe("custom cursor: cosmetic only", () => {
  it("never takes a click: pointer-events none on every drawn part", () => {
    for (const s of [".site-cursor-anchor", ".site-cursor", ".site-cursor-dot", ".site-cursor-ring"]) {
      expect(declarationsOf(s)).toContain("pointer-events: none;");
    }
  });

  it("is hidden from assistive technology and never focusable", () => {
    const html = renderToStaticMarkup(createElement(CursorView, { shown: true, mode: "ring" }));
    expect(html).toMatch(/^<div aria-hidden="true"/);
    expect(html).not.toMatch(/tabindex|role=|<button|<a /);
  });

  it("does not touch focus, keys or default actions", () => {
    for (const source of [component, logic]) {
      expect(source).not.toMatch(/\.focus\(|\.blur\(|keydown|keyup|preventDefault|stopPropagation|tabIndex/);
    }
    // Every pointer listener is passive, so it cannot hold up scrolling or cancel anything.
    const listeners = [...component.matchAll(/addEventListener\("(pointer\w+|scroll)", \w+(, opts)?\)/g)];
    expect(listeners.length).toBe(4);
    expect(component).not.toMatch(/["']scroll["']|["']wheel["']/);
    for (const l of listeners) expect(l[2]).toBe(", opts");
  });

  it("keeps the pointer position in memory only: nothing is stored or sent", () => {
    for (const source of [component, logic]) {
      expect(source).not.toMatch(/fetch\(|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|gtag|dataLayer/);
    }
  });

  it("loads no image from anywhere: the dot is drawn inline", () => {
    expect(rules).not.toMatch(/url\((?!"data:)/);
  });

  it("is loaded once, from index.css", () => {
    const index = readFileSync(join(SRC, "index.css"), "utf8");
    expect(index).toContain('@import "./site/custom-cursor.css" layer(components);');
  });
});
