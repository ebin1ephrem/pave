// Search and sharing tags for the public pages: title, description, canonical, Open Graph,
// Twitter card, robots and structured data. Every title and description is taken from wording
// already on that page. No image tags until a logo file exists (see OG_IMAGE).
import { SITE } from "./config";
import { FAQ, type FaqItem } from "./content";

export const SITE_ORIGIN = "https://getpave.si";
export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 155;
/** Set to a path under public/ once the logo or share image exists; null renders no image tags. */
export const OG_IMAGE: string | null = null;

export interface PageMeta {
  title: string;
  description: string;
  /** Kept out of search results (forms with personal data, one-off states). */
  noindex?: boolean;
}

export const PUBLIC_PATHS = [
  "/",
  "/product",
  "/framework",
  "/who-its-for",
  "/pricing",
  "/about",
  "/demo",
  "/faq",
  "/privacy",
  "/terms",
  "/accessibility",
  "/privacy-request",
  "/unsubscribe",
] as const;
export type PublicPath = (typeof PUBLIC_PATHS)[number];

export function pageMeta(path: PublicPath): PageMeta {
  switch (path) {
    case "/":
      return {
        title: "PAVE — Venture progression assessment for startup programs",
        description:
          "PAVE assesses each venture across six dimensions. Later stages need attached proof that a program manager can open.",
      };
    case "/product":
      return {
        title: "How PAVE works — assessment, evidence, dashboard, report",
        description: "PAVE replaces the forms, spreadsheets and scattered notes a program uses to track its startups.",
      };
    case "/framework":
      return {
        title: "The Venture Progression Assessment Framework",
        description:
          "A way to say, with evidence, how far a venture has come and what stands between it and the next stage.",
      };
    case "/who-its-for":
      return {
        title: "Who PAVE is for — startup programs",
        description:
          "How startup support programs use PAVE to set a Benchmark for each venture, direct support and report results to funders.",
      };
    case "/pricing":
      return {
        title: "PAVE pricing — per program, per startup, per evaluation",
        description: "PAVE is priced per program, per startup and per evaluation. The final price is on request. Founders do not pay.",
      };
    case "/about":
      return {
        title: "About PAVE and Merstra",
        description:
          "About PAVE: what it measures, how it works and who is behind it.",
      };
    case "/demo":
      return {
        title: "Book a PAVE demo",
        description: SITE.demoMinutesConfirmed
          ? `See PAVE with your own program in mind. Book a ${SITE.demoMinutes}-minute demo with the Merstra team.`
          : "See PAVE with your own program in mind. Book a demo with the Merstra team.",
      };
    case "/faq":
      return {
        title: "PAVE FAQ — questions from startup programs",
        description:
          "Answers to common questions about PAVE: who fills in the assessment, what counts as evidence and how scores change.",
      };
    case "/privacy":
      return { title: "Privacy Policy — PAVE", description: "The Privacy Policy for PAVE, the Venture Progression Assessment tool." };
    case "/terms":
      return { title: "Terms of Service — PAVE", description: "The Terms of Service for PAVE, the Venture Progression Assessment tool." };
    case "/accessibility":
      return {
        title: "Accessibility statement — PAVE",
        description: "How accessible PAVE is: what we checked, the problems we know about, and how to report one.",
      };
    case "/privacy-request":
      return {
        title: "Privacy request — PAVE",
        description: "Ask to see, correct, download or delete your data in PAVE, or to withdraw your consent.",
        noindex: true,
      };
    case "/unsubscribe":
      return { title: "Stop reminder emails — PAVE", description: "Stop PAVE reminder emails.", noindex: true };
  }
}

export const canonicalUrl = (path: string) => `${SITE_ORIGIN}${path === "/" ? "/" : path.replace(/\/+$/, "")}`;

/** One head element the page owns. `key` finds it again on the next page. */
export type HeadTag =
  | { el: "meta"; key: string; attrs: Record<string, string> }
  | { el: "link"; key: string; attrs: Record<string, string> };

const ROBOTS_NOINDEX = "noindex, nofollow";

/** Every tag for one public page. A noindex page gets robots and no canonical. */
export function headTags(path: string, meta: PageMeta): HeadTag[] {
  const url = canonicalUrl(path);
  const tags: HeadTag[] = [
    { el: "meta", key: "description", attrs: { name: "description", content: meta.description } },
    { el: "meta", key: "og:title", attrs: { property: "og:title", content: meta.title } },
    { el: "meta", key: "og:description", attrs: { property: "og:description", content: meta.description } },
    { el: "meta", key: "og:url", attrs: { property: "og:url", content: url } },
    { el: "meta", key: "og:type", attrs: { property: "og:type", content: "website" } },
    { el: "meta", key: "og:site_name", attrs: { property: "og:site_name", content: "PAVE" } },
    { el: "meta", key: "twitter:card", attrs: { name: "twitter:card", content: OG_IMAGE ? "summary_large_image" : "summary" } },
    { el: "meta", key: "twitter:title", attrs: { name: "twitter:title", content: meta.title } },
    { el: "meta", key: "twitter:description", attrs: { name: "twitter:description", content: meta.description } },
  ];
  if (OG_IMAGE) {
    tags.push({ el: "meta", key: "og:image", attrs: { property: "og:image", content: `${SITE_ORIGIN}${OG_IMAGE}` } });
    tags.push({ el: "meta", key: "twitter:image", attrs: { name: "twitter:image", content: `${SITE_ORIGIN}${OG_IMAGE}` } });
  }
  if (meta.noindex) tags.push({ el: "meta", key: "robots", attrs: { name: "robots", content: ROBOTS_NOINDEX } });
  else tags.push({ el: "link", key: "canonical", attrs: { rel: "canonical", href: url } });
  return tags;
}

/** Tags for a page that must never be indexed (sign-in, signed-in app, not found). */
export const noindexTags = (): HeadTag[] => [{ el: "meta", key: "robots", attrs: { name: "robots", content: ROBOTS_NOINDEX } }];

// Structured data ---------------------------------------------------------------------------------

/** Home page: the name and address only. */
export const organizationLd = () => ({ "@context": "https://schema.org", "@type": "Organization", name: "PAVE", url: `${SITE_ORIGIN}/` });

/**
 * FAQ page: only items the public page shows in production. Hidden items never go in, not even in
 * a development build (where the page itself shows them, outlined).
 */
export function faqLd(items: FaqItem[] = FAQ) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items
      .filter((f) => !f.hidden)
      .map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

// Applying to the document ------------------------------------------------------------------------

const OWNED = "data-seo";

/**
 * Writes the title, the given tags and structured data into <head>, and removes any tag an earlier
 * page set that this page does not (so a noindex never lingers on the next page). A null title is
 * left alone: only for a wrapper whose page sets its own title (src/lib/page-title.ts).
 */
export function applyHead(doc: Document, title: string | null, tags: HeadTag[], jsonLd: object | null) {
  if (title !== null) doc.title = title;
  const keep = new Set(tags.map((t) => t.key));
  // index.html ships a plain description; take it over so there is only one.
  doc.head.querySelectorAll(`meta[name="description"]:not([${OWNED}])`).forEach((n) => n.remove());
  doc.head.querySelectorAll(`[${OWNED}]`).forEach((n) => {
    if (!keep.has(n.getAttribute(OWNED) ?? "")) n.remove();
  });
  for (const t of tags) {
    let node = doc.head.querySelector(`[${OWNED}="${t.key}"]`);
    if (!node) {
      node = doc.createElement(t.el);
      node.setAttribute(OWNED, t.key);
      doc.head.appendChild(node);
    }
    for (const [k, v] of Object.entries(t.attrs)) node.setAttribute(k, v);
  }
  if (jsonLd) {
    const script = doc.createElement("script");
    script.type = "application/ld+json";
    script.setAttribute(OWNED, "ld+json");
    // "<" escaped so answer text can never close the script element.
    script.textContent = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
    doc.head.querySelector(`[${OWNED}="ld+json"]`)?.remove();
    doc.head.appendChild(script);
  }
}
