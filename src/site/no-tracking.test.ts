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

  /** The one exception: the public site's drawn cursor, which must follow the pointer to draw the dot
   * under it. What it reads goes only into the dot's position for the next frame. */
  const CURSOR = "src/site/components/site-cursor.tsx";
  /** Approved exception, hero only (pending Ebin's confirmation): the home hero's drifting slabs, which
   * answer a mouse over the hero. What it reads goes only into the next drawing. */
  const FLOW = "src/site/motion/hero-flow.ts";
  /** Approved exception, problem section only (pending Ebin's confirmation): its cloud of dots drifts by a
   * pixel while on screen. A frame loop and nothing else: it never reads the pointer or the scrolling. */
  const DOTS = "src/site/motion/problem-dots-loop.ts";
  /** Approved exception, the sector drawings only (pending Ebin): a still, very soft lime glow behind each. */
  const GLOW = "src/site/components/sector-drawings.tsx";
  /** Approved exception, behind the other public pages' titles only (pending Ebin): the hero's slabs in a slim
   * band. The hero's file draws it, in a mode that never listens to the pointer. */
  const BAND = "src/site/components/slab-band.tsx";
  /** Approved exceptions, the home page's ending only (pending Ebin): the closing card's float and the footer
   * button's bob (CSS animations), and the drift of the dots behind the questions and of the card's dots. */
  const ENDING = "src/site/components/closing.tsx";
  const ENDING_DOTS = "src/site/motion/closing-dots.ts";
  /** The landing intro: its drawing has a finite frame loop. It never reads the pointer or the
   * scrolling, and stores nothing (src/site/motion/intro.test.ts). */
  const INTRO_PLAY = "src/site/motion/intro-play.ts";
  /** Back and Forward: a short run of frames until the page stands where it was left. */
  const RESTORE = "src/site/scroll-restore.ts";

  it("has no pointer, mouse or touch movement listeners anywhere in the app, apart from the drawn cursor and the hero's slabs", () => {
    expect(hits(/(mouse|pointer|touch)(move|over|out|rawupdate)\b|on(Mouse|Pointer|Touch)(Move|Over|Out)\b/i)).toEqual([CURSOR, FLOW]);
  });

  it("never reads pointer coordinates, apart from the drawn cursor placing its dot and the hero's slabs", () => {
    expect(hits(/\b(client|page|screen|movement|offset|layer)[XY]\b/)).toEqual([CURSOR, FLOW]);
    const cursor = files.find((f) => f.path === CURSOR)!.text;
    expect(cursor.match(/\bclient[XY]\b/g)).toEqual(["clientX", "clientY"]);
    expect(cursor).toContain("x = e.clientX;");
    expect(cursor).toContain("y = e.clientY;");
    expect(cursor).toContain('root.current?.style.setProperty("transform", `translate3d(${x}px, ${y}px, 0)`);');
    // What it reads stays on the page: nothing stored, sent or logged.
    expect(cursor).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|document\.cookie|console\./);
  });

  it("keeps the hero's exception to one marked file: a pointer over the hero, kept in one local variable for drawing", () => {
    const flow = files.find((f) => f.path === FLOW)!.text;
    expect(hits(/Approved exception/)).toEqual([ENDING, GLOW, BAND, ENDING_DOTS, FLOW, DOTS]);
    expect(flow).toContain("Approved exception: hero only (pending Ebin's confirmation)");
    expect(flow.match(/\bclient[XY]\b/g)).toEqual(["clientX", "clientY"]);
    expect(flow).toContain("pointer = { x: e.clientX, y: e.clientY };");
    expect([...flow.matchAll(/addEventListener\("(\w+)"/g)].map((m) => m[1])).toEqual(["visibilitychange", "pointermove", "pointerleave"]);
    // Never on the window or document: only over the hero.
    expect(flow).not.toMatch(/(window|document)\.addEventListener\("pointer/);
    expect(flow).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|console\.|analytics|gtag|dataLayer|postMessage|dispatchEvent|dataset|import\(/i);
    // It imports nothing but the hero's own geometry and the canvas's sharpness.
    expect([...flow.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["@/site/components/hero-field-geometry", "./stage"]);
  });

  it("keeps the slab band's exception to one marked file: no listener, no loop of its own, and the pointer always off", () => {
    const band = files.find((f) => f.path === BAND)!.text;
    expect(band).toContain("Approved exception: drifting slabs behind page titles (pending Ebin)");
    expect(band).toContain("startHeroFlow(el, band, { motion, pointer: false, band: { words } })");
    expect(band).not.toMatch(/addEventListener|requestAnimationFrame|matchMedia|mouse|wheel|touch|scroll(X|Y|Top|Left)|(client|page|screen)[XY]|on(Mouse|Pointer|Touch)/i);
    expect(band).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|console\.|analytics|gtag|dataLayer|postMessage|dispatchEvent|dataset/i);
    // And in the drawing itself, a band never gets the pointer even if it were asked to.
    expect(files.find((f) => f.path === FLOW)!.text).toContain("const answers = options.pointer && !band;");
    expect(hits(/<SlabBand\b/)).toEqual(["src/site/components/page-hero.tsx"]);
  });

  it("keeps the problem section's exception to one marked file: a frame loop, with no pointer, mouse, touch or scroll listener", () => {
    const loop = files.find((f) => f.path === DOTS)!.text;
    expect(loop).toContain("Approved exception: problem section only (pending Ebin's confirmation)");
    expect([...loop.matchAll(/addEventListener\("(\w+)"/g)].map((m) => m[1])).toEqual(["visibilitychange"]);
    expect(loop).not.toMatch(/pointer(move|down|up|enter|leave|over)|mouse|touch(start|move|end)|wheel|scroll(X|Y|Top|Left)|(client|page|screen)[XY]/i);
    expect(loop).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|console\.|analytics|gtag|dataLayer|postMessage|dispatchEvent|dataset|import\(/i);
    expect([...loop.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["@/site/components/dot-bridge-geometry", "@/site/components/dot-passage", "@/site/components/problem-dots-geometry", "@/site/components/roadmap-geometry", "./stage"]);
    // The timelines tell it when its stretch of the page is entered and left, and nothing else.
    const motion = files.find((f) => f.path === "src/site/motion/problem-motion.tsx")!.text;
    expect([...motion.matchAll(/\bon[A-Z]\w+(?=: tell)/g)].map((m) => m[0])).toEqual(["onToggle", "onRefresh"]);
  });

  it("keeps the ending's dots to drawing: no listener, no loop of its own, nothing read but sizes, nothing stored or sent", () => {
    const dots = files.find((f) => f.path === ENDING_DOTS)!.text;
    expect(dots).toContain("Approved exception: idle drift of the dots behind the questions and of the closing card's dots (pending Ebin)");
    // Whether this is a touch screen decides how many dots there are; no touch is ever listened for.
    expect(dots.match(/touch/gi)).toEqual(["touch"]);
    expect(dots).toContain("currentStage().touch");
    expect(dots).not.toMatch(/addEventListener|requestAnimationFrame|pointer|mouse|wheel|scroll(X|Y|Top|Left)|(client|page|screen)[XY]/i);
    expect(dots).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|console\.|analytics|gtag|dataLayer|postMessage|dispatchEvent|dataset|import\(/i);
    expect([...dots.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["@/site/components/closing-passage", "@/site/components/closing-geometry", "@/site/components/problem-dots-geometry", "./stage"]);
    const ending = files.find((f) => f.path === ENDING)!.text;
    expect(ending).not.toMatch(/addEventListener|on(Mouse|Pointer|Touch)|useState/);
  });

  it("runs frame loops only where they were before, in the hero's and the problem section's marked files, in the intro's drawing (finite) and in Back's return to a page's place (two seconds at most)", () => {
    expect(hits(/requestAnimationFrame/).sort()).toEqual(["src/site/components/scroll-chrome.tsx", "src/site/components/site-cursor.tsx", FLOW, DOTS, INTRO_PLAY, RESTORE].sort());
  });

  it("keeps the places Back returns to in memory only, each read once as a page is left", () => {
    const restore = files.find((f) => f.path === RESTORE)!.text;
    expect(restore).toContain("const places = new Map<string, number>();");
    expect(restore).not.toMatch(/addEventListener|fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|console\.|gtag|dataLayer|import /);
    expect(hits(/rememberPlace\(/)).toEqual(["src/site/components/site-layout.tsx"]);
    expect(files.find((f) => f.path === "src/site/components/site-layout.tsx")!.text.match(/scrollY/g)).toHaveLength(1);
  });

  it("has exactly one scroll listener: the site's scroll chrome, which keeps two true/false values and a bar width", () => {
    expect(hits(/["'](scroll|wheel)["']|\bon(Scroll|Wheel)\b/)).toEqual(["src/site/components/scroll-chrome.tsx"]);
    const chrome = files.find((f) => f.path === "src/site/components/scroll-chrome.tsx")!.text;
    expect(chrome.match(/addEventListener\(\s*["'](scroll|wheel)["']/g)).toHaveLength(1);
    expect(chrome).toContain('window.addEventListener("scroll", schedule, { passive: true });');
    expect(chrome).toContain("setFloating(y > FLOAT_AFTER_PX);");
    expect(chrome).toContain("setPastScreen(y > window.innerHeight);");
    expect(chrome).toContain("progressRef.current.style.transform = `scaleX(${fraction})`;");
    // What it reads stays on the page: nothing stored, sent or logged.
    expect(chrome).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|document\.cookie|console\./);
  });

  it("covers the scroll motion (src/site/motion): no listeners or positions of its own, and nothing stored, sent or logged", () => {
    const motion = files.filter((f) => f.path.startsWith("src/site/motion/"));
    expect(motion.map((f) => f.path).sort()).toEqual([
      "src/site/motion/climb-motion.tsx",
      ENDING_DOTS,
      "src/site/motion/closing-motion.tsx",
      "src/site/motion/grid-motion.tsx",
      "src/site/motion/gsap-bundle.ts",
      "src/site/motion/gsap-loader.ts",
      FLOW,
      "src/site/motion/intro-boot.ts",
      "src/site/motion/intro-letters.ts",
      INTRO_PLAY,
      "src/site/motion/intro-thread.ts",
      "src/site/motion/line-reveal.tsx",
      "src/site/motion/plates-motion.tsx",
      "src/site/motion/prism-motion.tsx",
      DOTS,
      "src/site/motion/problem-motion.tsx",
      "src/site/motion/roadmap-motion.tsx",
      "src/site/motion/screens-motion.tsx",
      "src/site/motion/scroll-refresh.tsx",
      "src/site/motion/sector-motion.tsx",
      "src/site/motion/shape-dots.ts",
      "src/site/motion/shapes-motion.tsx",
      "src/site/motion/stage.ts",
      "src/site/motion/use-motion.ts",
    ]);
    for (const { path, text } of motion.filter((f) => f.path !== FLOW)) {
      // GSAP's ScrollTrigger reads the scroll position inside the browser to drive the animation; this
      // code never listens for scrolling or the pointer itself, and never reads a position to keep it.
      expect(text, path).not.toMatch(/addEventListener\(\s*["'](scroll|wheel|pointer\w*|mouse\w*|touch\w*)["']/);
      expect(text, path).not.toMatch(/\b(scrollY|scrollX|pageYOffset|pageXOffset|scrollTop|scrollLeft)\b|\b(client|page|screen|movement|offset|layer)[XY]\b/);
      expect(text, path).not.toMatch(/\.(progress|scroll)\(\)|onUpdate|getVelocity/);
      expect(text, path).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|gtag|dataLayer/);
    }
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
