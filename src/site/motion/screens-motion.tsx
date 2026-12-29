import { useEffect, useRef } from "react";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";
import { READY_ATTR, screenHeight } from "./stage";

/**
 * Scroll motion for the three screens on the Product page (src/site/components/screens.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): beside each other the stage is held by CSS (position:
 *   sticky) and one timeline scrubbed to the page slides the screens in from the right and below, one after
 *   another, onto the fan. In portrait nothing is held: each screen slides in as it comes up.
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; the fan is simply there.
 *
 * Transforms and opacity only. Everything is reverted on unmount.
 */
export const SCREENS_MODE_ATTR = "data-screens-mode";

/** Where a screen comes from, as shares of its own size, and how much further it is turned (degrees) there. */
export const ENTER = { side: { x: 70, y: 45, turn: -16 }, portrait: { x: 34, y: 22, turn: -8 } } as const;
/** On the timeline, from 0 to 1: when each screen sets off, and how long it takes. What is left is the hold. */
export const SLIDE = { at: [0, 0.26, 0.52], duration: 0.34 } as const;
/** The story starts with the section's top this far down the window (a share of it). */
export const START = 0.8;

export function useScreensMotion() {
  const root = useRef<HTMLElement>(null);
  const { mode, layout, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = root.current;
        if (cancelled || !el) return;
        const stage = el.querySelector("[data-scene-stage]")!;
        const cards = Array.from(el.querySelectorAll<HTMLElement>("[data-screen]"));
        const from = ENTER[layout];
        const away = { xPercent: from.x, yPercent: from.y, rotationY: `+=${from.turn}`, opacity: 0 };
        const media = gsap.context(() => {
          if (layout === "side") {
            const timeline = gsap.timeline({
              defaults: { ease: "power2.out", duration: SLIDE.duration },
              scrollTrigger: { trigger: el, start: () => `top ${Math.round(screenHeight() * START)}px`, end: "bottom bottom", scrub: true, invalidateOnRefresh: true },
            });
            cards.forEach((card, i) => timeline.from(card, away, SLIDE.at[i]!));
            timeline.set({}, {}, 1);
            return;
          }
          for (const card of cards) {
            // The section's place in the page does not move with the card, which would move its own start.
            const top = () => card.offsetTop + (card.offsetParent as HTMLElement).offsetTop;
            gsap.from(card, {
              ...away,
              ease: "power2.out",
              scrollTrigger: { trigger: el, start: () => `top+=${top()} ${Math.round(screenHeight() * 0.95)}px`, end: () => `+=${Math.round(screenHeight() * 0.45)}`, scrub: true, invalidateOnRefresh: true },
            });
          }
        });
        stage.setAttribute(READY_ATTR, "");
        ScrollTrigger.refresh();
        undo = () => {
          media.revert();
          stage.removeAttribute(READY_ATTR);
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
  }, [enabled, layout]);

  return { root, mode };
}
