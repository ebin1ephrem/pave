import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FAQ, visibleFaq } from "./content";
import {
  applyHead,
  canonicalUrl,
  DESCRIPTION_MAX,
  faqLd,
  headTags,
  noindexTags,
  OG_IMAGE,
  organizationLd,
  pageMeta,
  PUBLIC_PATHS,
  TITLE_MAX,
} from "./seo";

afterEach(() => vi.unstubAllEnvs());

/** "Stage 4", "nine stages", "9 stages" and the like: stage detail the public site does not show. */
const STAGE_DETAIL = /\bstage\s+\d|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+stages\b/i;

const INDEXED = ["/", "/product", "/framework", "/who-its-for", "/pricing", "/about", "/demo", "/faq", "/privacy", "/terms", "/accessibility"] as const;

describe("titles and descriptions", () => {
  it("are under 60 and 155 characters on every public page", () => {
    for (const p of PUBLIC_PATHS) {
      const m = pageMeta(p);
      expect(m.title.length, `${p} title: ${m.title}`).toBeLessThan(TITLE_MAX);
      expect(m.description.length, `${p} description`).toBeLessThan(DESCRIPTION_MAX);
      expect(m.title.trim()).toBe(m.title);
      expect(m.description.length).toBeGreaterThan(20);
    }
  });

  it("are unique per page", () => {
    const titles = PUBLIC_PATHS.map((p) => pageMeta(p).title);
    const descriptions = PUBLIC_PATHS.map((p) => pageMeta(p).description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("never show stage detail: no stage number and no stage count", () => {
    for (const p of PUBLIC_PATHS) expect(`${pageMeta(p).title} ${pageMeta(p).description}`).not.toMatch(STAGE_DETAIL);
  });

  it("keep stage detail out of index.html too", () => {
    const head = readFileSync("index.html", "utf8");
    expect(head).not.toMatch(STAGE_DETAIL);
    expect(head).toContain(`content="${pageMeta("/").description}"`);
  });

  it("are used by every public page component", () => {
    const uses: Record<string, string> = {
      "home.tsx": 'usePageMeta("/")',
      "product.tsx": 'usePageMeta("/product")',
      "framework.tsx": 'usePageMeta("/framework")',
      "who.tsx": 'usePageMeta("/who-its-for")',
      "pricing.tsx": 'usePageMeta("/pricing")',
      "about.tsx": 'usePageMeta("/about")',
      "accessibility.tsx": 'usePageMeta("/accessibility")',
      "demo.tsx": 'usePageMeta("/demo", { noindex: status === "sent" })',
      "faq.tsx": 'usePageMeta("/faq")',
      "legal.tsx": 'usePageMeta(kind === "privacy" ? "/privacy" : "/terms")',
      "privacy-request.tsx": 'usePageMeta("/privacy-request")',
      "unsubscribe.tsx": 'usePageMeta("/unsubscribe")',
    };
    for (const [file, call] of Object.entries(uses)) expect(readFileSync(`src/site/pages/${file}`, "utf8"), file).toContain(call);
  });
});

describe("canonical, sharing tags and robots", () => {
  const find = (tags: ReturnType<typeof headTags>, key: string) => tags.find((t) => t.key === key)?.attrs;

  it("points the canonical link at https://getpave.si plus the path", () => {
    expect(canonicalUrl("/")).toBe("https://getpave.si/");
    expect(canonicalUrl("/pricing")).toBe("https://getpave.si/pricing");
    expect(canonicalUrl("/faq/")).toBe("https://getpave.si/faq");
    for (const p of INDEXED) {
      const tags = headTags(p, pageMeta(p));
      expect(find(tags, "canonical")).toEqual({ rel: "canonical", href: canonicalUrl(p) });
      expect(find(tags, "robots")).toBeUndefined();
    }
  });

  it("gives every page Open Graph and Twitter title, description, url and type, and no image while none exists", () => {
    expect(OG_IMAGE).toBeNull();
    const m = pageMeta("/product");
    const tags = headTags("/product", m);
    expect(find(tags, "og:title")?.content).toBe(m.title);
    expect(find(tags, "og:description")?.content).toBe(m.description);
    expect(find(tags, "og:url")?.content).toBe("https://getpave.si/product");
    expect(find(tags, "og:type")?.content).toBe("website");
    expect(find(tags, "twitter:card")?.content).toBe("summary");
    expect(find(tags, "twitter:title")?.content).toBe(m.title);
    expect(find(tags, "twitter:description")?.content).toBe(m.description);
    expect(tags.some((t) => /image/.test(t.key))).toBe(false);
  });

  it("keeps /privacy-request and /unsubscribe out of search, with no canonical", () => {
    for (const p of ["/privacy-request", "/unsubscribe"] as const) {
      const tags = headTags(p, pageMeta(p));
      expect(find(tags, "robots")?.content).toBe("noindex, nofollow");
      expect(find(tags, "canonical")).toBeUndefined();
    }
  });

  it("keeps the demo confirmation state out of search", () => {
    expect(find(headTags("/demo", { ...pageMeta("/demo"), noindex: true }), "robots")?.content).toBe("noindex, nofollow");
    expect(find(headTags("/demo", pageMeta("/demo")), "robots")).toBeUndefined();
  });

  it("keeps sign-in, not found and every signed-in page out of search", () => {
    expect(noindexTags()).toEqual([{ el: "meta", key: "robots", attrs: { name: "robots", content: "noindex, nofollow" } }]);
    expect(readFileSync("src/pages/sign-in.tsx", "utf8")).toContain('useNoIndex("Sign in");');
    expect(readFileSync("src/pages/not-found.tsx", "utf8")).toContain('useNoIndex("Page not found");');
    // Every signed-in route sits behind RequireRole; its pages set their own titles (PageHeader).
    expect(readFileSync("src/pages/guard.tsx", "utf8")).toContain("useNoIndex(null);");
    const app = readFileSync("src/App.tsx", "utf8");
    for (const area of ["/founder", "/manager", "/customer", "/admin", "/account/privacy"]) {
      const at = app.indexOf(`path="${area}`);
      expect(app.lastIndexOf("<RequireRole", at), area).toBeGreaterThan(-1);
    }
  });
});

describe("structured data", () => {
  it("never contains stage detail", () => {
    for (const ld of [organizationLd(), faqLd()]) expect(JSON.stringify(ld)).not.toMatch(STAGE_DETAIL);
    // The pattern itself catches what it must.
    for (const bad of ["nine stages", "9 stages", "Nine Stages", "Stage 4", "stage 9"]) expect(bad).toMatch(STAGE_DETAIL);
  });

  it("describes the organisation on the home page with the name and URL only", () => {
    expect(organizationLd()).toEqual({ "@context": "https://schema.org", "@type": "Organization", name: "PAVE", url: "https://getpave.si/" });
  });

  it("lists exactly the visible FAQ items, with their visible text", () => {
    const shown = FAQ.filter((f) => !f.hidden);
    const ld = faqLd();
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity.map((q) => q.name)).toEqual(shown.map((f) => f.q));
    expect(ld.mainEntity.map((q) => q.acceptedAnswer.text)).toEqual(shown.map((f) => f.a));
  });

  it("never includes a hidden FAQ item, not even in a development build where the page shows it", () => {
    vi.stubEnv("DEV", true);
    const hidden = FAQ.filter((f) => f.hidden);
    expect(hidden.length).toBeGreaterThan(0);
    expect(visibleFaq().length).toBeGreaterThan(FAQ.length - hidden.length); // the page shows them in dev
    const json = JSON.stringify(faqLd());
    for (const f of hidden) {
      expect(json).not.toContain(f.q);
      expect(json).not.toContain(f.a);
    }
    expect(faqLd([{ q: "Q?", a: "A.", hidden: true }]).mainEntity).toEqual([]);
  });
});

// A tiny stand-in for document.head, enough for applyHead's three selectors.
class FakeEl {
  attrs = new Map<string, string>();
  textContent = "";
  type = "";
  constructor(
    public tag: string,
    private parent: FakeHead | null = null,
  ) {}
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
  }
  attach(p: FakeHead) {
    this.parent = p;
  }
}
class FakeHead {
  children: FakeEl[] = [];
  private match(sel: string) {
    return this.children.filter((c) => {
      let m = /^\[data-seo="(.+)"\]$/.exec(sel);
      if (m) return c.getAttribute("data-seo") === m[1];
      if (sel === "[data-seo]") return c.attrs.has("data-seo");
      if (sel === 'meta[name="description"]:not([data-seo])') return c.tag === "meta" && c.getAttribute("name") === "description" && !c.attrs.has("data-seo");
      m = null;
      throw new Error(`unsupported selector ${sel}`);
    });
  }
  querySelector(sel: string) {
    return this.match(sel)[0] ?? null;
  }
  querySelectorAll(sel: string) {
    return [...this.match(sel)];
  }
  appendChild(el: FakeEl) {
    el.attach(this);
    this.children.push(el);
  }
}
const fakeDoc = () => {
  const head = new FakeHead();
  const plain = new FakeEl("meta");
  plain.setAttribute("name", "description");
  head.appendChild(plain);
  return { title: "", head, createElement: (t: string) => new FakeEl(t) } as unknown as Document & { head: FakeHead };
};

describe("writing the head", () => {
  it("sets the title and tags once, replaces index.html's description, and clears a noindex on the next page", () => {
    const doc = fakeDoc();
    const head = doc.head as unknown as FakeHead;
    applyHead(doc, "Privacy request — PAVE", headTags("/privacy-request", pageMeta("/privacy-request")), null);
    expect(head.children.filter((c) => c.getAttribute("name") === "description")).toHaveLength(1);
    expect(head.querySelector('[data-seo="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");

    applyHead(doc, pageMeta("/faq").title, headTags("/faq", pageMeta("/faq")), faqLd());
    expect(doc.title).toBe(pageMeta("/faq").title);
    expect(head.querySelector('[data-seo="robots"]')).toBeNull();
    expect(head.querySelector('[data-seo="canonical"]')?.getAttribute("href")).toBe("https://getpave.si/faq");
    expect(head.children.filter((c) => c.getAttribute("name") === "description")).toHaveLength(1);
    expect(head.querySelector('[data-seo="ld+json"]')?.textContent).toContain('"FAQPage"');

    // The next page without structured data drops it.
    applyHead(doc, pageMeta("/about").title, headTags("/about", pageMeta("/about")), null);
    expect(head.querySelector('[data-seo="ld+json"]')).toBeNull();
  });

  it("escapes < in structured data so answer text cannot close the script", () => {
    const doc = fakeDoc();
    applyHead(doc, null, [], faqLd([{ q: "</script>?", a: "<b>" }]));
    const text = (doc.head as unknown as FakeHead).querySelector('[data-seo="ld+json"]')?.textContent ?? "";
    expect(text).not.toContain("<");
    expect(JSON.parse(text).mainEntity[0].name).toBe("</script>?");
  });
});
