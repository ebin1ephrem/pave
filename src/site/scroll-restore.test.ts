import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { PINNED, RESTORE_LIMIT_MS, SETTLED_FRAMES, forgetPlaces, layoutReady, placeOf, rememberPlace, restorePlace, takeOverRestoration, type RestoreEnv } from "./scroll-restore";

beforeEach(forgetPlaces);

/** A stand-in page: 16 ms frames run by hand, a height and a readiness that can change. */
function page(at: { height: number; ready: boolean }) {
  const state = { ...at, y: 0, hidden: false, clock: 0, jumps: 0 };
  let next: (() => void) | null = null;
  const env: RestoreEnv = {
    ready: () => state.ready,
    heights: () => ({ page: state.height, window: 800 }),
    jump: (y) => {
      state.jumps++;
      state.y = Math.min(y, state.height - 800);
    },
    frame: (run) => ((next = run), 1),
    cancel: () => (next = null),
    now: () => state.clock,
    hide: (on) => (state.hidden = on),
  };
  const run = (frames: number) => {
    for (let i = 0; i < frames && next; i++) {
      state.clock += 16;
      const now = next;
      next = null;
      now();
    }
  };
  return { state, env, run, waiting: () => next !== null };
}

describe("where each history entry was left", () => {
  it("is kept per entry, the last one winning, and unknown for an entry never left", () => {
    rememberPlace("a", 1200);
    rememberPlace("b", 0);
    rememberPlace("a", 3400.5);
    expect([placeOf("a"), placeOf("b"), placeOf("c")]).toEqual([3400.5, 0, undefined]);
  });

  it("asks the browser not to scroll by itself on the public site only, and hands it back", () => {
    const history = { scrollRestoration: "auto" as ScrollRestoration };
    const giveBack = takeOverRestoration(history);
    expect(history.scrollRestoration).toBe("manual");
    giveBack();
    expect(history.scrollRestoration).toBe("auto");
  });
});

describe("putting a page back", () => {
  it("waits, unseen, until the page is ready, tall enough and steady, and ends exactly where it was", () => {
    const p = page({ height: 1500, ready: false });
    restorePlace(9000, p.env);
    expect([p.state.hidden, p.state.y]).toEqual([true, 700]);
    p.run(10);
    p.state.height = 30000; // the pinned sections take their room
    p.run(10);
    expect([p.state.hidden, p.state.y]).toEqual([true, 9000]);
    p.state.ready = true;
    p.run(SETTLED_FRAMES - 1);
    expect(p.state.hidden).toBe(true);
    p.state.height = 30100; // a late change starts the count again
    p.run(2);
    expect(p.state.hidden).toBe(true);
    p.run(SETTLED_FRAMES);
    expect([p.state.hidden, p.state.y, p.waiting()]).toEqual([false, 9000, false]);
  });

  it("gives up after two seconds, as far down as the page goes, and never leaves it hidden", () => {
    const p = page({ height: 2000, ready: true });
    restorePlace(9000, p.env);
    p.run(1000);
    expect([p.state.hidden, p.state.y, p.waiting()]).toEqual([false, 1200, false]);
    expect(p.state.clock).toBeGreaterThanOrEqual(RESTORE_LIMIT_MS);
    expect(p.state.clock).toBeLessThan(RESTORE_LIMIT_MS + 32);
  });

  it("goes to the top at once, hiding nothing; and can be stopped, saying whether it was still under way", () => {
    const top = page({ height: 5000, ready: false });
    expect(restorePlace(0, top.env)()).toBe(false);
    expect([top.state.jumps, top.state.hidden, top.waiting()]).toEqual([1, false, false]);
    const p = page({ height: 5000, ready: false });
    const stop = restorePlace(900, p.env);
    p.run(3);
    expect([stop(), stop()]).toEqual([true, false]);
    expect([p.state.hidden, p.waiting()]).toEqual([false, false]);
  });

  it("takes the layout as ready once the fonts are in, the fade-in is over and every pinned stage is pinned", () => {
    const make = ({ fonts = "loaded", fading = false, pins = [true, true] }) => ({
      fonts: { status: fonts },
      querySelector: () => ({ getAnimations: () => [{ playState: fading ? "running" : "finished" }] }),
      querySelectorAll: () => pins.map((set) => ({ querySelector: (what: string) => (what === ".pin-spacer, [data-stage-ready]" && set ? {} : null) })),
    });
    expect(layoutReady(make({}))).toBe(true);
    for (const not of [{ fonts: "loading" }, { fading: true }, { pins: [true, false] }]) expect(layoutReady(make(not))).toBe(false);
    for (const name of ["climb", "problem", "roadmap"]) expect(PINNED).toContain(`[data-${name}-mode="pin"]`);
  });
});

describe("in the site layout", () => {
  const read = (...p: string[]) => readFileSync(join(__dirname, ...p), "utf8").replace(/\r\n/g, "\n");
  const layout = read("components", "site-layout.tsx");
  it("restores only on Back and Forward, to an entry left before; every new address goes to the top or its target as it did", () => {
    expect(layout).toContain('const back = useNavigationType() === "POP";');
    expect(layout).toContain("const place = back ? placeOf(key) : undefined;");
    expect(layout).toContain("if (back && placeOf(key) !== undefined) return;");
    expect(layout).toContain("window.scrollTo(0, 0);");
  });
  it("hides only the page's own content meanwhile, and the intro does not play when Back loads the page", () => {
    expect(read("..", "index.css")).toMatch(/html\[data-restoring\] \.site > main \{\s*opacity: 0;/);
    expect(read("motion", "intro-boot.ts")).toContain('?.type === "back_forward") return;');
  });
});
