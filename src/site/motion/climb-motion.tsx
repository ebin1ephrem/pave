import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for "The climb" (src/site/components/climb.tsx).
 *
 * - "pin" (wide screen, fine pointer, motion allowed): the stage pins at the centre of the screen for
 *   one extra screen of scrolling. Scrubbed to the scroll position, the nine slabs come in from a
 *   slight scatter (offset, turned a few degrees, faint) and settle one after another; the accent on
 *   slab 4 comes last. The extra scroll is reserved by the section itself (an empty block of one
 *   screen, rendered before the first paint), and ScrollTrigger pins with pinSpacing off: its pin
 *   spacer keeps the stage's own place, so nothing jumps when the pin starts or ends, or when GSAP
 *   arrives.
 * - "rise" (touch, coarse pointer or small screen, motion allowed): no pin. Each slab fades and rises
 *   once as it comes into view, in 350 ms.
 * - "static" (reduced motion, or GSAP failed to load): the finished staircase, as rendered.
 *
 * Nothing loops and nothing moves on its own: the pin is scrubbed, the rise plays once.
 * Everything is killed and reverted on unmount (a route change unmounts the page) and on a mode change.
 */

export type ClimbMode = "static" | "pin" | "rise";
export const CLIMB_RESERVE_ATTR = "data-climb-reserve";
/** Wide enough for the two-column layout, and tall enough for the stage to fit while pinned. */
export const CLIMB_WIDE_QUERY = "(min-width: 1024px) and (min-height: 640px)";

/** Where each slab starts in the pin: offset (SVG units), turned (degrees), faint. Fixed, not random. */
export const CLIMB_SCATTER = [
  { x: -60, y: 50, rotation: -6 },
  { x: 40, y: -40, rotation: 4 },
  { x: -30, y: 70, rotation: -3 },
  { x: 70, y: -60, rotation: 5 },
  { x: -50, y: 40, rotation: -5 },
  { x: 30, y: -70, rotation: 3 },
  { x: -70, y: 60, rotation: -4 },
  { x: 50, y: -30, rotation: 6 },
  { x: -20, y: 80, rotation: -2 },
] as const;
export const CLIMB_START_OPACITY = 0.3;
/** Timeline units: each slab settles over 1, the next starts 0.75 later, the accent takes 0.6 at the end. */
export const CLIMB_TIMING = { settle: 1, gap: 0.75, accent: 0.6 } as const;
/** The one-time rise on small screens and touch. */
export const CLIMB_RISE = { durationS: 0.35, risePx: 12 } as const;

export function climbMode(s: { motion: boolean; fine: boolean; wide: boolean; failed: boolean }): ClimbMode {
  if (!s.motion || s.failed) return "static";
  return s.fine && s.wide ? "pin" : "rise";
}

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

export function useClimbMotion(stage: RefObject<HTMLElement>, reserve: RefObject<HTMLElement>): { mode: ClimbMode } {
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  const wide = useWide();
  const [failed, setFailed] = useState(false);
  const mode = climbMode({ motion, fine, wide, failed });
  const enabled = mode !== "static";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = stage.current;
        if (cancelled || !el) return;
        const slabs = Array.from(el.querySelectorAll<SVGGElement>("[data-climb-step]")).sort(
          (a, b) => Number(a.dataset.climbStep) - Number(b.dataset.climbStep),
        );
        const accent = el.querySelector<SVGGElement>("[data-climb-accent]");

        if (mode === "pin") {
          const space = reserve.current;
          if (!space) return;
          const timeline = gsap.timeline({
            defaults: { ease: "power2.out" },
            scrollTrigger: {
              trigger: el,
              pin: el,
              pinSpacing: false,
              start: "center center",
              end: () => `+=${space.offsetHeight}`,
              scrub: true,
              invalidateOnRefresh: true,
            },
          });
          slabs.forEach((slab, i) => {
            const from = CLIMB_SCATTER[i] ?? CLIMB_SCATTER[0];
            timeline.fromTo(
              slab,
              { x: from.x, y: from.y, rotation: from.rotation, opacity: CLIMB_START_OPACITY, transformOrigin: "50% 50%" },
              { x: 0, y: 0, rotation: 0, opacity: 1, duration: CLIMB_TIMING.settle },
              i * CLIMB_TIMING.gap,
            );
          });
          if (accent) timeline.fromTo(accent, { opacity: 0 }, { opacity: 1, duration: CLIMB_TIMING.accent }, ">");
          // Other triggers on the page (the thread line, heading reveals) measure again with the pin in place.
          ScrollTrigger.refresh();
          undo = () => {
            timeline.scrollTrigger?.kill(true);
            timeline.kill();
            gsap.set([...slabs, accent].filter(Boolean), { clearProps: "transform,opacity" });
            ScrollTrigger.refresh();
          };
          return;
        }

        const tweens = slabs.map((slab) =>
          gsap.from(slab, {
            opacity: 0,
            y: CLIMB_RISE.risePx,
            duration: CLIMB_RISE.durationS,
            ease: "power2.out",
            scrollTrigger: { trigger: slab, start: "top 92%", once: true },
          }),
        );
        undo = () => {
          for (const t of tweens) {
            t.scrollTrigger?.kill();
            t.kill();
          }
          gsap.set(slabs, { clearProps: "transform,opacity" });
        };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled, mode, stage, reserve]);

  return { mode };
}
