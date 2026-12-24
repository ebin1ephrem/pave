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
const hits = (re: RegExp, among = files) => among.filter((f) => re.test(f.text)).map((f) => f.path);

describe("no pointer, mouse or scroll tracking", () => {
  it("finds the site's source files", () => {
    expect(site.length).toBeGreaterThan(10);
    expect(site.map(rel)).toContain("src/site/pages/demo.tsx");
  });

  /** The one exception: the public site's drawn cursor, which must follow the pointer to draw the dot
   * under it. What it reads goes only into the dot's position for the next frame. */
  const CURSOR = "src/site/components/site-cursor.tsx";

  it("has no pointer, mouse or touch movement listeners anywhere in the app, apart from the drawn cursor", () => {
    expect(hits(/(mouse|pointer|touch)(move|over|out|rawupdate)\b|on(Mouse|Pointer|Touch)(Move|Over|Out)\b/i)).toEqual([CURSOR]);
  });

  it("never reads pointer coordinates, apart from the drawn cursor placing its dot", () => {
    expect(hits(/\b(client|page|screen|movement|offset|layer)[XY]\b/)).toEqual([CURSOR]);
    const cursor = files.find((f) => f.path === CURSOR)!.text;
    expect(cursor.match(/\bclient[XY]\b/g)).toEqual(["clientX", "clientY"]);
    expect(cursor).toContain("x = e.clientX;");
    expect(cursor).toContain("y = e.clientY;");
    expect(cursor).toContain('root.current?.style.setProperty("transform", `translate3d(${x}px, ${y}px, 0)`);');
    // What it reads stays on the page: nothing stored, sent or logged.
    expect(cursor).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|document\.cookie|console\./);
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
      "src/site/motion/gsap-bundle.ts",
      "src/site/motion/gsap-loader.ts",
      "src/site/motion/line-reveal.tsx",
      "src/site/motion/thread-line.tsx",
      "src/site/motion/use-motion.ts",
    ]);
    for (const { path, text } of motion) {
      // GSAP's ScrollTrigger reads the scroll position inside the browser to drive the animation; this
      // code never listens for scrolling or the pointer itself, and never reads a position to keep it.
      expect(text, path).not.toMatch(/addEventListener\(\s*["'](scroll|wheel|pointer\w*|mouse\w*|touch\w*)["']/);
      expect(text, path).not.toMatch(/\b(scrollY|scrollX|pageYOffset|pageXOffset|scrollTop|scrollLeft)\b|\b(client|page|screen|movement|offset|layer)[XY]\b/);
      expect(text, path).not.toMatch(/\.(progress|scroll)\(\)|onUpdate|getVelocity/);
      expect(text, path).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|gtag|dataLayer/);
    }
  });

  it("covers P (src/site/p): no timers, no listeners but the width query's change, no positions, nothing stored, sent or logged", () => {
    const p = files.filter((f) => f.path.startsWith("src/site/p/"));
    expect(p.map((f) => f.path).sort()).toEqual([
      "src/site/p/beats.ts",
      "src/site/p/p-character.tsx",
      "src/site/p/p-guide.tsx",
      "src/site/p/p-motion.ts",
      "src/site/p/p-place.ts",
      "src/site/p/p-poses.ts",
      "src/site/p/p-stage.tsx",
    ]);
    for (const { path, text } of p) {
      // ScrollTrigger reads the scroll position inside the browser; P's eyes look where the page
      // tells them (beats.ts, and ScrollTrigger's own direction as blocks pass), never at the pointer.
      expect(text, path).not.toMatch(/\bsetInterval\b|\bsetTimeout\b|requestAnimationFrame|requestIdleCallback|onUpdate|getVelocity|\.observe\(|repeat:|yoyo/);
      expect(text, path).not.toMatch(/(mouse|pointer|touch)(move|over|out|enter|leave|down|up)\b|on(Mouse|Pointer|Touch)\w+|\b(client|page|screen|movement|offset|layer)[XY]\b/i);
      expect(text, path).not.toMatch(/\b(scrollY|scrollX|pageYOffset|pageXOffset|scrollTop|scrollLeft)\b|\.(progress|scroll)\(\)/);
      expect(text, path).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|gtag|dataLayer/);
      // The width query's "change", and ScrollTrigger's own "refresh" (P plans its spots again after
      // ScrollTrigger measures the page).
      for (const m of text.matchAll(/(\w+)\.addEventListener\(\s*["'](\w+)["']/g)) expect([m[1], m[2]], path).toEqual(m[2] === "refresh" ? ["ScrollTrigger", "refresh"] : [m[1], "change"]);
      expect(text, path).not.toMatch(/(?<!ScrollTrigger)\.addEventListener\(\s*["'](?!change)/);
    }
  });

  it("sends no beacons and loads no analytics script", () => {
    expect(hits(/sendBeacon|gtag\(|dataLayer|googletagmanager|google-analytics|posthog|mixpanel|hotjar|clarity\.ms|plausible|umami|segment\.(com|io)|analytics\.(track|page)\(/i)).toEqual([]);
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
