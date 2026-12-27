import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BEATS, MODEL_SHARE, START } from "@/site/components/dot-passage";
import { CLIMB_WIDE_QUERY, climbMode } from "./climb-motion";
import { loadGsap } from "./gsap-loader";
import { ROADMAP_TOP } from "./roadmap-motion";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for the problem section (src/site/components/problem-dots.tsx).
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the climb's and the roadmap's query): the stage, the
 *   window less the header, pins for three extra screens, one per item. One timeline is scrubbed to it: it
 *   moves `beat` from 0 to 3, which the layer of dots draws (problem-dots-loop.ts), and cross-fades the texts
 *   and the ticks at the boundaries. Three more scrubbed timelines, pinning nothing, move the rest of the
 *   dots' passage (dot-passage.ts): from the climb's last frame to here, on to the roadmap's first, and
 *   through its first seconds while its cells rise. Fully reversible.
 *   The climb's and the roadmap's own timelines are not touched. The one thing changed on either is the
 *   opacity of the climb's scene, which its timeline never sets: the layer fades it as the dots take over.
 *   The extra scroll is reserved by the section itself and ScrollTrigger pins with pinSpacing off, as the
 *   climb and the roadmap do, so nothing jumps.
 * - "still" (reduced motion, touch, small screens, or GSAP failed to load): nothing here runs; each item
 *   has a still picture.
 *
 * Only opacity is animated, and pointer events follow it: every item stays readable to a screen reader.
 * Everything is killed and reverted on unmount and on a mode change.
 */

export { BEATS };
/** As in problem-dots-geometry.ts (tested to match), written here too so that the page itself does not load it. */
export const TEXT_FADE = 0.09;

export type ProblemMode = "pin" | "still";
export const problemMode = (s: Parameters<typeof climbMode>[0]): ProblemMode => (climbMode(s) === "pin" ? "pin" : "still");
/** Where the pinned stage's top sits: clear of the floating site header (--problem-top in the CSS). */
export const PROBLEM_TOP = 88;
/** The extra scroll the pin plays over, in screens (the section's reserve is h-[300vh]). */
export const PIN_SCREENS = BEATS;
/** How visible a tick is while its beat is not the one shown. */
export const TICK_REST = 0.2;

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(CLIMB_WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export function useProblemMotion() {
  const stage = useRef<HTMLDivElement>(null);
  const reserve = useRef<HTMLDivElement>(null);
  /** The dots' passage: moved by the timelines, read by the layer. */
  const passage = useRef({ ...START, active: false, onActive: null as (() => void) | null });
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  const wide = useWide();
  const [failed, setFailed] = useState(false);
  const mode = problemMode({ motion, fine, wide, failed });
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = stage.current;
        const space = reserve.current;
        if (cancelled || !el || !space) return;
        const texts = Array.from(el.querySelectorAll<HTMLElement>("[data-problem-text]"));
        const ticks = Array.from(el.querySelectorAll<HTMLElement>("[data-problem-tick]"));
        if (texts.length !== BEATS || ticks.length !== BEATS) return;
        const state = passage.current;
        const root = el.closest<HTMLElement>(".problem");
        const climb = document.querySelector<HTMLElement>("[data-climb-mode]");
        const climbStage = climb?.querySelector<HTMLElement>(".page-shell");
        const roadmap = document.querySelector<HTMLElement>("[data-roadmap-mode]");

        const timeline = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: el,
            pin: el,
            pinSpacing: false,
            start: `top ${PROBLEM_TOP}px`,
            end: () => `+=${space.offsetHeight}`,
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
        timeline.fromTo(state, { beat: 0 }, { beat: BEATS, duration: BEATS }, 0);
        texts.forEach((text, i) => timeline.set(text, { opacity: i === 0 ? 1 : 0, pointerEvents: i === 0 ? "auto" : "none" }, 0));
        ticks.forEach((tick, i) => timeline.set(tick, { opacity: i === 0 ? 1 : TICK_REST }, 0));
        for (let b = 1; b < BEATS; b++) {
          const at = b - TEXT_FADE;
          const duration = 2 * TEXT_FADE;
          timeline.to(texts[b - 1]!, { opacity: 0, duration }, at);
          timeline.to(texts[b]!, { opacity: 1, duration }, at);
          timeline.to(ticks[b - 1]!, { opacity: TICK_REST, duration }, at);
          timeline.to(ticks[b]!, { opacity: 1, duration }, at);
          timeline.set(texts[b - 1]!, { pointerEvents: "none" }, b);
          timeline.set(texts[b]!, { pointerEvents: "auto" }, b);
        }

        // The hand-overs. Each is measured from sections that are never pinned themselves.
        const links: ScrollTrigger[] = [];
        if (root && climb && climbStage && roadmap) {
          const common = { scrub: true, invalidateOnRefresh: true } as const;
          // Where the climb's pin ends: its stage in the middle of the window, at the foot of its section.
          const climbEnds = { trigger: climb, start: () => `bottom center+=${climbStage.offsetHeight / 2}` };
          const roadmapStarts = (after = 0) => `top+=${roadmap.clientTop + after} ${ROADMAP_TOP}px`;
          // The roadmap may switch to its pinned layout a moment after this section does, so its reserve is looked
          // for on every refresh (it asks for one itself once it is ready).
          const modelStands = () => roadmapStarts((roadmap.querySelector<HTMLElement>("[data-roadmap-reserve]")?.offsetHeight ?? 0) * MODEL_SHARE);
          const part = (name: "a" | "b" | "c", scrollTrigger: ScrollTrigger.Vars) => {
            const link = gsap.fromTo(state, { [name]: 0 }, { [name]: 1, ease: "none", overwrite: false, scrollTrigger: { ...common, ...scrollTrigger } });
            links.push(link.scrollTrigger!);
          };
          part("a", { ...climbEnds, endTrigger: root, end: `top ${PROBLEM_TOP}px` });
          part("b", { trigger: root, start: "bottom bottom", endTrigger: roadmap, end: () => roadmapStarts() });
          part("c", { trigger: roadmap, start: () => roadmapStarts(), end: modelStands });
          const tell = (self: { isActive: boolean }) => {
            state.active = self.isActive;
            state.onActive?.();
          };
          links.push(ScrollTrigger.create({ ...climbEnds, endTrigger: roadmap, end: modelStands, onToggle: tell, onRefresh: tell }));
        }

        // Other triggers on the page (the roadmap, heading reveals) measure again with the pin in place.
        ScrollTrigger.refresh();
        undo = () => {
          for (const link of links) {
            link.animation?.kill();
            link.kill();
          }
          timeline.scrollTrigger?.kill(true);
          timeline.kill();
          gsap.set([...texts, ...ticks], { clearProps: "all" });
          Object.assign(state, START, { active: false });
          state.onActive?.();
          ScrollTrigger.refresh();
        };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled]);

  return { stage, reserve, passage, mode };
}
