import type { ReactNode } from "react";
import { useClosingMotion } from "@/site/motion/closing-motion";

/**
 * The home page's closing card (its words are the closing band's own, passed in by site-layout.tsx).
 *
 * - Pinned (with motion): the dots behind the questions gather into the card's shape, the card
 *   comes in over them, and it breaks into dots on the way to the footer (src/site/motion/closing-motion.tsx).
 *   Each box round the card has one job, so their transforms never fight: its place (never moved; the dots
 *   measure it), the turn in depth (scrolling), the hover's scale, and the float.
 * - Otherwise: the closing band as on every other page.
 *
 * The card is frosted glass over a dark field, all of it inside the card's own shape (ClosingGlass): the page behind it
 * is white, and see-through glass would put white words on white. The three layers at three depths, moved by the
 * scroll, are the slabs seen through the frost.
 *
 * Approved exceptions, both CSS animations in index.css: the held card floats a few px, and stops under the
 * mouse (pending Ebin); the footer's "Ask a question" bobs a few px, and stops under the mouse and with
 * keyboard focus (pending Ebin).
 */
export function ClosingGlass() {
  return (
    <span aria-hidden="true" className="closing-glass">
      <span className="closing-depth">
        <span className="closing-layer" data-closing-layer="" />
        <span className="closing-layer" data-closing-layer="" />
        <span className="closing-layer" data-closing-layer="" />
      </span>
      <span className="closing-pane" />
      <span className="closing-mesh" />
    </span>
  );
}

export function Closing({ band, words }: { band: ReactNode; words: ReactNode }) {
  const { section, stage, mode } = useClosingMotion();
  if (mode !== "pin") return <div data-closing-mode="still">{band}</div>;
  return (
    <section ref={section} className="closing" data-closing-mode="pin">
      <div ref={stage} className="closing-stage" data-closing-stage="">
        <div className="closing-place" data-closing-place="">
          <div className="closing-turn" data-closing-turn="">
            <div className="closing-hover">
              <div className="closing-float">
                <div className="closing-card on-dark bg-ink text-on-dark" data-closing-card="">
                  <ClosingGlass />
                  <div className="relative" data-closing-words="">
                    {words}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* The extra scroll the pin plays over, in place before GSAP loads so nothing below moves. */}
      <div aria-hidden="true" data-closing-reserve="" className="h-[160vh]" />
    </section>
  );
}
