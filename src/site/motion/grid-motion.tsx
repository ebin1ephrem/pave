import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BOW, GRID_TOP, MORPH, PANEL, SETTLE, TOTAL, arrivals, flightOf } from "@/site/components/cohort-flight";
import { CLIMB_WIDE_QUERY, climbMode } from "./climb-motion";
import { loadGsap } from "./gsap-loader";
import { ROADMAP_TOP } from "./roadmap-motion";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for the cohort grid (src/site/components/cohort-grid.tsx).
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the climb's and the roadmap's query): from the end of
 *   the roadmap's pin, the six names on its chart turn into lime balls, which cross the window and land on
 *   their own columns' names while the grid is pinned; then the grid appears as one. One scrubbed timeline
 *   (cohort-flight.ts), fully reversible; transform and opacity only.
 *   The roadmap's own timeline is over by then and is not touched. The one thing changed on it is the opacity
 *   of the names on its chart, which its timeline never sets, and only after its pin has ended.
 * - "still" (reduced motion, touch, small screens, or GSAP failed to load): nothing here runs; the grid is
 *   simply there.
 *
 * Every position is measured again on each refresh. Everything is killed and reverted on unmount.
 */

export type GridMode = "pin" | "still";
export const gridMode = (s: Parameters<typeof climbMode>[0]): GridMode => (climbMode(s) === "pin" ? "pin" : "still");

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The shared rule of the page's later pinned sections: the roadmap's thresholds, and off if GSAP fails. */
export function usePinned() {
  const [wide, setWide] = useState(false);
  const [failed, setFailed] = useState(false);
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(CLIMB_WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return { mode: gridMode({ motion, fine, wide, failed }), fail: () => setFailed(true) };
}

export function useGridMotion() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { mode, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const root = section.current;
        const el = stage.current;
        if (cancelled || !root || !el) return;
        const all = (selector: string, from: ParentNode = root) => Array.from(from.querySelectorAll<HTMLElement>(selector));
        const [panel, reserve] = [all("[data-grid-panel]")[0], all("[data-grid-reserve]")[0]];
        const heads = all("[data-grid-head]");
        const [balls, bows, dots, names] = ["ball", "bow", "dot", "name"].map((part) => all(`[data-flight-${part}]`)) as [HTMLElement[], HTMLElement[], HTMLElement[], HTMLElement[]];
        const roadmap = document.querySelector<HTMLElement>("[data-roadmap-mode]");
        const chart = roadmap ? all(".roadmap-chart-art > svg text", roadmap) : [];
        const roadStage = roadmap?.querySelector<HTMLElement>(".roadmap-stage");
        if (!panel || !reserve || !roadmap || !roadStage || [heads, balls, bows, dots, names, chart].some((list) => list.length !== 6)) return;

        const pin = ScrollTrigger.create({ trigger: el, pin: el, pinSpacing: false, start: `top ${GRID_TOP}px`, end: () => `+=${reserve.offsetHeight}`, invalidateOnRefresh: true });

        // Distances between two places on the page hold wherever it is scrolled to.
        const box = (of: Element) => of.getBoundingClientRect();
        const roadmapRun = () => roadmap.clientTop + (roadmap.querySelector<HTMLElement>("[data-roadmap-reserve]")?.offsetHeight ?? 0);
        /** The whole scroll of the hand-over (px): from the roadmap's last pinned frame to the grid's. */
        const run = () => box(root).bottom - window.innerHeight - (box(roadmap).top + roadmapRun() - ROADMAP_TOP);
        const middle = (of: Element) => box(of).left + box(of).width / 2;
        const height = (of: Element, within: Element, top: number) => top + box(of).top + box(of).height / 2 - box(within).top;
        /** Where the page has carried a chart's name by the time its ball leaves. */
        const carried = (i: number, at: number) => height(chart[i]!, roadStage, ROADMAP_TOP) - (at / TOTAL) * run();
        const headY = (i: number) => height(heads[i]!, el, GRID_TOP);

        const timeline = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: roadmap,
            start: () => `top+=${roadmapRun()} ${ROADMAP_TOP}px`,
            endTrigger: root,
            end: "bottom bottom",
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
        timeline.set(panel, { opacity: 0, pointerEvents: "none" }, 0);
        timeline.set(names, { opacity: 0 }, 0);
        arrivals().forEach((i, k) => {
          const { leave, land } = flightOf(k);
          const flight = land - leave;
          const bow = () => BOW[k]! * window.innerHeight;
          timeline.set(balls[i]!, { x: () => middle(chart[i]!), y: () => carried(i, 0) }, 0);
          timeline.set(names[i]!, { x: () => middle(heads[i]!), y: () => headY(i), xPercent: -50, yPercent: -50 }, 0);
          // The name contracts into the ball, and both ride up with the page until the ball leaves.
          timeline.to(chart[i]!, { opacity: 0, duration: MORPH.duration * 0.6 }, MORPH.at);
          timeline.fromTo(dots[i]!, { opacity: 0, scaleX: () => box(chart[i]!).width / 16, scaleY: 1.2 }, { opacity: 1, duration: MORPH.duration * 0.5 }, MORPH.at);
          timeline.to(dots[i]!, { scaleX: 1, scaleY: 1, duration: MORPH.duration * 0.7, ease: "power2.inOut" }, MORPH.at + MORPH.duration * 0.3);
          timeline.to(balls[i]!, { y: () => carried(i, leave), duration: leave }, 0);
          // Across the window on an arc: the straight way, and a bow out and back in on the element inside.
          timeline.to(balls[i]!, { x: () => middle(heads[i]!), y: () => headY(i), duration: flight, ease: "sine.inOut" }, leave);
          timeline.fromTo(bows[i]!, { y: 0 }, { y: bow, duration: flight / 2, ease: "sine.inOut" }, leave);
          timeline.to(bows[i]!, { y: 0, duration: flight / 2, ease: "sine.inOut" }, leave + flight / 2);
          // It lands on its column, and goes into the column's name.
          timeline.to(dots[i]!, { scale: 0, duration: SETTLE.duration, ease: "power2.in" }, land);
          timeline.to(names[i]!, { opacity: 1, duration: SETTLE.duration }, land);
        });
        // The grid as one, over the names already in their places.
        timeline.to(panel, { opacity: 1, duration: PANEL.duration }, PANEL.at);
        timeline.set(panel, { pointerEvents: "auto" }, PANEL.at + PANEL.duration);
        timeline.set(names, { opacity: 0 }, PANEL.at + PANEL.duration);
        timeline.set({}, {}, TOTAL);

        // Other triggers on the page measure again with the pin in place.
        ScrollTrigger.refresh();
        undo = () => {
          timeline.scrollTrigger?.kill();
          timeline.kill();
          pin.kill(true);
          gsap.set([panel, ...balls, ...bows, ...dots, ...names, ...chart], { clearProps: "all" });
          ScrollTrigger.refresh();
        };
      })
      .catch(() => {
        if (!cancelled) fail();
      });
    return () => {
      cancelled = true;
      undo?.();
    };
    // `fail` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { section, stage, mode };
}
