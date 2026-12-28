import { useEffect, useRef } from "react";
import { useProblemMotion } from "@/site/motion/problem-motion";

/**
 * The problem section's three items beside one cloud of dots that takes a shape for each: a hexagon with
 * thin sectors, three towers on uneven ground, a crooked pile of sheets built one by one.
 *
 * - Pinned (with motion): the items take turns left, right, left with the shape on the other side, or in
 *   portrait each below the shape (src/site/motion/problem-motion.tsx, stage.ts). The dots are one canvas over the window, behind all text: they
 *   come from the climb's staircase and go on to become the roadmap's cells.
 * - Otherwise: the three items one under the other, each with a still picture of its finished shape.
 *
 * The items are always all in the page, in order. The canvases are decoration. What draws them
 * (src/site/motion/problem-dots-loop.ts) is a chunk of its own, fetched when the section comes near.
 */

export interface ProblemItem {
  title: string;
  body: string;
}

/** How near the section is, in windows, when the drawing is fetched. */
export const NEAR_MARGIN = "100% 0px";

/** Calls back once, when the element is about a window away or nearer. */
export function whenNear(el: Element, run: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    run();
    return () => undefined;
  }
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      run();
    },
    { rootMargin: NEAR_MARGIN },
  );
  seen.observe(el);
  return () => seen.disconnect();
}

export function ProblemDots({ items }: { items: readonly ProblemItem[] }) {
  const { stage, reserve, passage, mode } = useProblemMotion();
  const pinned = mode === "pin";
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let cancelled = false;
    let stops: (() => void)[] = [];
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      // The same layer also serves the page's ending (src/site/motion/closing-dots.ts), when there is one.
      const ending = pinned && document.querySelector('[data-closing-mode="pin"]') ? import("@/site/motion/closing-dots") : null;
      Promise.all([import("@/site/motion/problem-dots-loop"), ending])
        .then(([{ startDotLayer, drawProblemStill }, later]) => {
          if (cancelled) return;
          if (pinned) {
            const stop = layer.current && startDotLayer(layer.current, el, passage.current, later?.closingLayer() ?? null);
            if (stop) stops = [stop];
          } else {
            stops = Array.from(el.querySelectorAll<HTMLCanvasElement>("[data-problem-still]")).map((canvas, i) => drawProblemStill(canvas, i));
          }
        })
        .catch(() => undefined);
    };
    const near = [el, ...(pinned ? document.querySelectorAll("[data-questions], [data-closing-mode]") : [])].map((part) => whenNear(part, start));
    return () => {
      cancelled = true;
      for (const cancelNear of near) cancelNear();
      for (const stop of stops) stop();
    };
  }, [pinned, passage]);

  return (
    <div ref={root} className="problem" data-problem-mode={mode}>
      <div ref={stage} className="problem-stage">
        <ol className="problem-items">
          {items.map(({ title, body }, i) => (
            <li key={title} className="problem-item" data-problem-item={i + 1}>
              <div className="problem-text" data-problem-text="">
                <h3 className="problem-title">{title}</h3>
                <p className="problem-copy">{body}</p>
              </div>
              {!pinned && <canvas aria-hidden="true" className="problem-still" data-problem-still="" />}
            </li>
          ))}
        </ol>
        {pinned && (
          <div aria-hidden="true" className="problem-ticks">
            {items.map(({ title }) => (
              <span key={title} data-problem-tick="" />
            ))}
          </div>
        )}
      </div>
      {pinned && <div ref={reserve} aria-hidden="true" data-problem-reserve="" className="h-[300vh]" />}
      {/* Last, so React never has to insert next to the pinned stage; outside it, so it stays with the window. */}
      {pinned && <canvas ref={layer} aria-hidden="true" hidden={true} className="dot-layer" />}
    </div>
  );
}
