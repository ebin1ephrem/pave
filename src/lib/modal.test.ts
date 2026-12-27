import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FOCUSABLE, inertOutside, lockScroll, tabTarget, type TreeNode } from "@/lib/modal";

/** A tiny element tree: enough for inertOutside. */
class El implements TreeNode {
  parentElement: El | null = null;
  children: El[] = [];
  attrs = new Map<string, string>();
  constructor(public name: string) {}
  append(...kids: El[]) {
    for (const k of kids) {
      k.parentElement = this;
      this.children.push(k);
    }
    return this;
  }
  hasAttribute(n: string) {
    return this.attrs.has(n);
  }
  setAttribute(n: string, v: string) {
    this.attrs.set(n, v);
  }
  removeAttribute(n: string) {
    this.attrs.delete(n);
  }
}

describe("tabTarget: Tab and Shift+Tab wrap inside the dialog", () => {
  it("Tab on the last item goes to the first", () => expect(tabTarget(3, 2, false)).toBe(0));
  it("Shift+Tab on the first item goes to the last", () => expect(tabTarget(3, 0, true)).toBe(2));
  it("in the middle the browser moves as usual", () => {
    expect(tabTarget(3, 1, false)).toBeNull();
    expect(tabTarget(3, 1, true)).toBeNull();
  });
  it("focus outside the items is brought back in", () => {
    expect(tabTarget(3, -1, false)).toBe(0);
    expect(tabTarget(3, -1, true)).toBe(2);
  });
  it("one item keeps focus on itself", () => {
    expect(tabTarget(1, 0, false)).toBe(0);
    expect(tabTarget(1, 0, true)).toBe(0);
  });
  it("nothing focusable keeps focus where it is", () => expect(tabTarget(0, -1, false)).toBe(-1));
});

describe("inertOutside: the page behind cannot be reached", () => {
  // body > [header, main > [content, overlay > dialog], footer]
  const build = () => {
    const body = new El("body");
    const header = new El("header");
    const main = new El("main");
    const content = new El("content");
    const overlay = new El("overlay");
    const dialog = new El("dialog");
    const footer = new El("footer");
    const inside = new El("inside");
    dialog.append(inside);
    overlay.append(dialog);
    main.append(content, overlay);
    body.append(header, main, footer);
    return { body, header, main, content, overlay, dialog, footer, inside };
  };

  it("makes every sibling of the dialog and its ancestors inert, and nothing on the dialog's path", () => {
    const t = build();
    inertOutside(t.dialog, t.body);
    for (const n of [t.header, t.content, t.footer]) expect(n.hasAttribute("inert"), n.name).toBe(true);
    for (const n of [t.body, t.main, t.overlay, t.dialog, t.inside]) expect(n.hasAttribute("inert"), n.name).toBe(false);
  });

  it("undoes only what it changed", () => {
    const t = build();
    t.footer.setAttribute("inert", "");
    const restore = inertOutside(t.dialog, t.body);
    restore();
    expect(t.header.hasAttribute("inert")).toBe(false);
    expect(t.content.hasAttribute("inert")).toBe(false);
    expect(t.footer.hasAttribute("inert")).toBe(true);
  });
});

describe("lockScroll", () => {
  it("stops the page scrolling and restores the previous value", () => {
    const body = { style: { overflow: "auto" } };
    const unlock = lockScroll(body);
    expect(body.style.overflow).toBe("hidden");
    unlock();
    expect(body.style.overflow).toBe("auto");
  });
});

describe("FOCUSABLE", () => {
  it("skips disabled controls and tabindex -1", () => {
    expect(FOCUSABLE).toContain("button:not([disabled])");
    expect(FOCUSABLE).toContain('[tabindex]:not([tabindex="-1"])');
  });
});

describe("evidence preview", () => {
  it("uses the shared modal behaviour on the dialog, starting on Close", () => {
    const src = readFileSync("src/pages/manager/startup-detail.tsx", "utf8");
    expect(src).toContain("useModal(dialog, onClose, close);");
    expect(src).toMatch(/<div ref=\{dialog\} role="dialog" aria-modal="true" aria-labelledby="preview-title"/);
  });
});
