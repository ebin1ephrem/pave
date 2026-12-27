import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const rel = (p: string) => relative(ROOT, p).replaceAll("\\", "/");

/** Every source file under a folder, tests excluded (this file names the patterns it looks for). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

const site = sources(join(ROOT, "src", "site"));
const app = sources(join(ROOT, "src"));
const files = [...app.map((p) => ({ path: rel(p), text: readFileSync(p, "utf8") })), { path: "index.html", text: readFileSync(join(ROOT, "index.html"), "utf8") }];
/** Every analytics or tracking product other than the one Google Analytics loader. */
const TRACKERS = /sendBeacon|posthog|mixpanel|hotjar|clarity\.ms|plausible|umami|segment\.(com|io)|analytics\.(track|page)\(|facebook\.net|fbq\(|connect\.facebook|linkedin\.com\/(px|insight)|_linkedin_partner|snap\.licdn|doubleclick|googleadservices|googlesyndication|adservice\.google|ttq\.|analytics\.tiktok|matomo|_paq|heap(analytics)?\.|amplitude|fullstory|mouseflow|crazyegg|yandex|metrika|newrelic|nr-data|sentry|datadog|logrocket|intercom|hs-scripts|hubspot|cdn\.segment/i;
const hits = (re: RegExp, among = files) => among.filter((f) => re.test(f.text)).map((f) => f.path);

describe("no pointer, mouse or scroll tracking", () => {
  it("finds the site's source files", () => {
    expect(site.length).toBeGreaterThan(10);
    expect(site.map(rel)).toContain("src/site/pages/demo.tsx");
  });

  it("has no pointer, mouse or touch movement listeners anywhere in the app", () => {
    expect(hits(/(mouse|pointer|touch)(move|over|out|rawupdate)\b|on(Mouse|Pointer|Touch)(Move|Over|Out)\b/i)).toEqual([]);
  });

  it("never reads pointer coordinates", () => {
    expect(hits(/\b(client|page|screen|movement|offset|layer)[XY]\b/)).toEqual([]);
  });

  it("has exactly one scroll listener: the site header's border, which only keeps a true/false in state", () => {
    expect(hits(/["'](scroll|wheel)["']|\bon(Scroll|Wheel)\b/)).toEqual(["src/site/components/site-layout.tsx"]);
    const layout = files.find((f) => f.path === "src/site/components/site-layout.tsx")!.text;
    expect(layout.match(/addEventListener\(\s*["'](scroll|wheel)["']/g)).toHaveLength(1);
    expect(layout).toContain('const onScroll = () => setScrolled(window.scrollY > 8);');
    expect(layout).toContain('window.addEventListener("scroll", onScroll, { passive: true });');
  });

  it("sends no beacons and loads no other analytics or tracking script", () => {
    expect(hits(TRACKERS)).toEqual([]);
  });

  it("allows Google Analytics in one loader only: src/site/analytics.ts", () => {
    expect(hits(/gtag|dataLayer|googletagmanager|google-analytics|analytics\.google|ga-disable/i)).toEqual(["src/site/analytics.ts"]);
  });

  it("lets that loader reach only the exact Google hosts", () => {
    const loader = files.find((f) => f.path === "src/site/analytics.ts")!.text;
    const hosts = [...loader.matchAll(/https?:\/\/[^\s"'`/]+/g)].map((m) => m[0]);
    expect([...new Set(hosts)].sort()).toEqual(["https://*.analytics.google.com", "https://*.google-analytics.com", "https://www.googletagmanager.com"]);
  });

  it("only lazy-loads the loader, from the one component the public site layout renders", () => {
    expect(hits(/from\s+["']@\/site\/analytics["']|import\(\s*["']@\/site\/analytics["']\s*\)/)).toEqual(["src/site/components/site-analytics.tsx"]);
    expect(files.find((f) => f.path === "src/site/components/site-analytics.tsx")!.text).not.toMatch(/^import[^;]*["']@\/site\/analytics["']/m);
    expect(hits(/<SiteAnalytics\b/)).toEqual(["src/site/components/site-layout.tsx"]);
  });

  it("would catch other trackers: the pattern is not blind", () => {
    for (const sample of ["posthog.init()", "fbq('track')", "https://cdn.segment.com/x.js", "https://stats.g.doubleclick.net", "window._paq.push()", "mixpanel.track()", "navigator.sendBeacon(u)"]) expect(sample).toMatch(TRACKERS);
  });
});

describe("Turnstile script placement", () => {
  it("is loaded from Cloudflare by one module only, never from index.html", () => {
    expect(hits(/challenges\.cloudflare\.com/)).toEqual(["src/site/turnstile.ts"]);
  });

  it("is rendered only by pages with a form: the demo page, the footer's question form and the privacy request form", () => {
    expect(hits(/<TurnstileWidget\b/)).toEqual([
      "src/site/components/footer-question.tsx",
      "src/site/pages/demo.tsx",
      "src/site/pages/privacy-request.tsx",
    ]);
  });

  it("is rendered only with the actions \"demo\", \"footer\" and \"privacy_request\"", () => {
    const actions = files.flatMap((f) => [...f.text.matchAll(/<TurnstileWidget\b[^>]*?\baction=(?:"([^"]*)"|\{([^}]*)\})/g)].map((m) => m[1] ?? `{${m[2]}}`));
    expect(actions.sort()).toEqual(["demo", "footer", "privacy_request"]);
  });
});
