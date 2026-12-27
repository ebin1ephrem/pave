import type { ReactNode } from "react";
import { DIMENSIONS } from "../../../framework/schema";
import type { CohortGridRow } from "@/site/data/cohort-grid-data";
import { useGridMotion } from "@/site/motion/grid-motion";
import { CohortChangeGrid } from "./visuals";

/**
 * The "In practice" section: its words, and beside them the cohort grid from Benchmark to Endline over the
 * four figures.
 *
 * - Pinned (wide screens with motion): the names on the roadmap's chart fly over as balls and become the
 *   grid's columns, then the grid appears (src/site/motion/grid-motion.tsx). The balls and the copies of the
 *   names they turn into are decoration, fixed to the window.
 * - Otherwise: the grid is simply there, and scrolls sideways where it does not fit.
 */
export interface CohortFigure {
  value: string;
  label: string;
}

export function CohortGrid({ words, rows, sample, figures }: { words: ReactNode; rows: readonly CohortGridRow[]; sample: boolean; figures: readonly CohortFigure[] }) {
  const { section, stage, mode } = useGridMotion();
  const pinned = mode === "pin";
  return (
    <section ref={section} className="cohort" data-grid-mode={mode}>
      <div ref={stage} className="cohort-stage page-shell">
        <div data-reveal="" className="cohort-words [--reveal-duration:320ms]">
          {words}
        </div>
        <div className="cohort-panel" data-grid-panel="">
          <CohortChangeGrid rows={rows} sample={sample} />
          <dl className="cohort-figures">
            {figures.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {/* The extra scroll the pin plays over, in place before GSAP loads so nothing below moves. */}
      {pinned && <div aria-hidden="true" data-grid-reserve="" className="h-[100vh]" />}
      {pinned && (
        <div aria-hidden="true" className="cohort-flight">
          {DIMENSIONS.map((d) => (
            <span key={d.code} className="cohort-ball" data-flight-ball="">
              <span data-flight-bow="">
                <i data-flight-dot="" />
              </span>
            </span>
          ))}
          {DIMENSIONS.map((d) => (
            <span key={d.code} className="cohort-name" data-flight-name="">
              {d.name}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
