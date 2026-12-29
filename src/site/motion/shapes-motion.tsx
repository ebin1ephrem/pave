import { useEffect, useRef } from "react";
import { TRAVEL } from "@/site/components/shape-dots-geometry";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";
import { readingLine } from "./prism-motion";
import { READY_ATTR } from "./stage";

/**
 * Scroll motion for the Who it's for page's shapes (src/site/components/audience-shapes.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): one canvas is held by CSS (position: sticky) while the four
 *   texts scroll past it, and one timeline scrubbed to the page takes its dots from each audience's shape to the
 *   next, between the two texts.
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): each text has its own shape beside it, drawn once.
 *
 * The drawing (shape-dots.ts) is a chunk of its own. The dots move only with the page.
 */
export const SHAPES_MODE_ATTR = "data-shapes-mode";

export function useShapesMotion() {
  const root = useRef<HTMLDivElement>(null);
  const { mode, layout, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    Promise.all([loadGsap(), import("./shape-dots")])
      .then(([{ gsap, ScrollTrigger }, { drawShapes }]) => {
        const el = root.current;
        if (cancelled || !el) return;
        const stage = el.querySelector("[data-scene-stage]")!;
        const texts = el.querySelectorAll("[data-scene-text]");
        const drawing = drawShapes(el.querySelector<HTMLCanvasElement>("[data-shapes-canvas]")!, 0, layout);
        if (!drawing) return fail();
        const line = () => `center ${readingLine(stage, layout)}px`;
        const media = gsap.context(() => {
          const timeline = gsap.timeline({
            defaults: { ease: "none", duration: TRAVEL.to - TRAVEL.from },
            scrollTrigger: { trigger: texts[0], start: line, endTrigger: texts[texts.length - 1], end: line, scrub: true, invalidateOnRefresh: true },
          });
          for (let i = 1; i < texts.length; i++) timeline.to(drawing, { at: i }, i - 1 + TRAVEL.from);
          timeline.set({}, {}, texts.length - 1);
        });
        stage.setAttribute(READY_ATTR, "");
        ScrollTrigger.refresh();
        undo = () => {
          media.revert();
          drawing.stop();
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

  // Without motion: each text's own still picture.
  useEffect(() => {
    if (enabled) return;
    let cancelled = false;
    let stops: (() => void)[] = [];
    import("./shape-dots")
      .then(({ drawShapes }) => {
        if (cancelled || !root.current) return;
        stops = Array.from(root.current.querySelectorAll<HTMLCanvasElement>("[data-shape-still]")).map((canvas, i) => drawShapes(canvas, i, "portrait")?.stop ?? (() => undefined));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stops.forEach((stop) => stop());
    };
  }, [enabled]);

  return { root, mode };
}
