import { useEffect, useRef } from "react";
import { FACES, turnFor } from "@/site/components/dimension-prism-geometry";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";
import { READY_ATTR } from "./stage";

/**
 * Scroll motion for the Framework page's prism (src/site/components/dimension-prism.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): the prism is held by CSS (position: sticky) while the six
 *   texts scroll past it, and one timeline scrubbed to the page turns it by one side from the middle of each text
 *   to the middle of the next, resting a little at each. The side in front has a lime edge.
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; the first side is in front.
 *
 * It turns only with the page, never on its own. Transforms and opacity only; everything is reverted on unmount.
 */
export const PRISM_MODE_ATTR = "data-prism-mode";
/** The lime edge leaves and arrives in this share of a turn, one after the other. */
export const EDGE = { out: 0.35, in: 0.65 } as const;

/** Where in the window a text's middle is level with the scene's own (px): beside it, or under it in portrait. */
export function readingLine(stage: Element, layout: "side" | "portrait"): number {
  const top = parseFloat(getComputedStyle(stage).top) || 0;
  const height = stage.getBoundingClientRect().height;
  return Math.round(layout === "side" ? top + height / 2 : (top + height + document.documentElement.clientHeight) / 2);
}

export function usePrismMotion() {
  const root = useRef<HTMLDivElement>(null);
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
        const texts = el.querySelectorAll("[data-scene-text]");
        const spin = el.querySelector("[data-prism-spin]");
        const edges = FACES.map((i) => el.querySelector(`[data-prism-edge="${i}"]`));
        const line = () => `center ${readingLine(stage, layout)}px`;
        const media = gsap.context(() => {
          const timeline = gsap.timeline({
            scrollTrigger: { trigger: texts[0], start: line, endTrigger: texts[texts.length - 1], end: line, scrub: true, invalidateOnRefresh: true },
          });
          FACES.slice(1).forEach((i) => {
            const at = i - 1;
            timeline.fromTo(spin, { rotation: turnFor(i - 1) }, { rotation: turnFor(i), duration: 1, ease: "sine.inOut", immediateRender: false }, at);
            timeline.fromTo(edges[i - 1]!, { opacity: 1 }, { opacity: 0, duration: EDGE.out, ease: "none", immediateRender: false }, at);
            timeline.fromTo(edges[i]!, { opacity: 0 }, { opacity: 1, duration: 1 - EDGE.in, ease: "none", immediateRender: false }, at + EDGE.in);
          });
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
