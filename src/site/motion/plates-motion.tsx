import { useEffect, useRef } from "react";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";
import { READY_ATTR } from "./stage";

/**
 * Scroll motion for the Pricing page's plates (src/site/components/price-plates.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): the plates start closer together and fan apart, scrubbed to
 *   the page: all four together beside each other, one after another as they come up in portrait. Nothing is held.
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; they stand apart.
 *
 * Only --fan moves, 0 to 1, from which the styles work out each plate's transform; so the plates already stand
 * closed before this is loaded, and nothing jumps. No plate is ever faded. Everything is reverted on unmount.
 */
export const PLATES_MODE_ATTR = "data-plates-mode";

export function usePlatesMotion() {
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
        const plates = Array.from(el.querySelectorAll<HTMLElement>("[data-plate]"));
        const media = gsap.context(() => {
          const open = (which: HTMLElement[], scroll: { start: string; end: string; trigger: Element }) =>
            gsap.fromTo(which, { "--fan": 0 }, { "--fan": 1, ease: "none", scrollTrigger: { ...scroll, scrub: true, invalidateOnRefresh: true } });
          // Clamped: what is in the window as the page opens starts from there, still closed.
          if (layout === "side") open(plates, { trigger: stage, start: "clamp(top 85%)", end: "clamp(center 52%)" });
          else for (const plate of plates) open([plate], { trigger: plate, start: "clamp(top 95%)", end: "clamp(top 50%)" });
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
