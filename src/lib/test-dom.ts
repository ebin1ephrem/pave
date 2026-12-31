import { vi } from "vitest";

/**
 * For tests only: the few parts of a browser document that React's own renderer needs, so a screen can
 * be mounted, clicked and focused without a DOM package. Call it before importing react-dom.
 */
export class TestNode {
  childNodes: TestNode[] = [];
  parentNode: TestNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  namespaceURI = "http://www.w3.org/1999/xhtml";
  text = "";
  heard: { type: string; run: (e: unknown) => void }[] = [];
  constructor(public nodeName: string, public nodeType = 1, public ownerDocument: unknown = null) {}
  get tagName() { return this.nodeName; }
  // React tells a radio button from a text field by these.
  get type() { return this.attrs.type ?? ""; }
  set type(v: string) { this.attrs.type = v; }
  get name() { return this.attrs.name ?? ""; }
  set name(v: string) { this.attrs.name = v; }
  get firstChild(): TestNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): TestNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): TestNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.text + this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v: string) { this.childNodes = []; this.text = v; }
  set nodeValue(v: string) { this.text = v; }
  appendChild(c: TestNode) { return this.insertBefore(c, null); }
  insertBefore(c: TestNode, before: TestNode | null) {
    c.parentNode?.removeChild(c);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c: TestNode) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; }
  contains(n: TestNode | null): boolean { return n === this || (!!n?.parentNode && this.contains(n.parentNode)); }
  setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
  removeAttribute(k: string) { delete this.attrs[k]; }
  addEventListener(type: string, run: (e: unknown) => void) { this.heard.push({ type, run }); }
  removeEventListener(type: string, run: (e: unknown) => void) { this.heard = this.heard.filter((h) => h.type !== type || h.run !== run); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  focus() { (this.ownerDocument as { activeElement: unknown }).activeElement = this; }
  scrollIntoView = vi.fn();
  /** Every element of this tag inside, in document order. */
  all(name: string): TestNode[] { return this.childNodes.flatMap((c) => [...(c.nodeName === name ? [c] : []), ...c.all(name)]); }
  find(match: (n: TestNode) => boolean): TestNode | null {
    for (const c of this.childNodes) {
      const hit = match(c) ? c : c.find(match);
      if (hit) return hit;
    }
    return null;
  }
}

/** Stubs `document` and `window`; undo with vi.unstubAllGlobals(). `page` is where to mount. */
export function installTestDom(win: Record<string, unknown> = {}) {
  const doc = new TestNode("#document", 9) as TestNode & { activeElement: TestNode | null; title: string };
  const page = new TestNode("DIV", 1, doc);
  doc.childNodes = [page];
  page.parentNode = doc;
  Object.assign(doc, {
    createElement: (t: string) => new TestNode(t.toUpperCase(), 1, doc),
    createElementNS: (_: string, t: string) => new TestNode(t, 1, doc),
    createTextNode: (t: string) => Object.assign(new TestNode("#text", 3, doc), { text: t }),
    getElementById: (id: string) => page.find((n) => n.attrs.id === id),
    head: { querySelectorAll: () => [], querySelector: () => null, appendChild: () => undefined },
    documentElement: doc,
    activeElement: null,
    title: "",
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new TestNode("window", 0), { document: doc, HTMLIFrameElement: class {}, scrollTo: () => undefined }, win));
  /** A click as React hears it, at the place it was mounted. */
  const click = (target: TestNode) => {
    const event = { type: "click", target, bubbles: true, cancelable: true, timeStamp: Date.now(), button: 0, preventDefault() {}, stopPropagation() {} };
    for (const h of [...page.heard]) if (h.type === "click") h.run(event);
  };
  return { doc, page, click };
}
