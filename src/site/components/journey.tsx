import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { JOURNEY_RESERVE_ATTR, useJourneyMotion } from "@/site/motion/journey-motion";
import { ROAD_SEGMENTS } from "./journey-geometry";

/**
 * "The journey" on the home page: the five steps from invitation to report as waypoint cards along a
 * road, with the three parts of the assessment as gates on its last stretch. The words are the home
 * page's own (passed in from home.tsx); this file adds none, only the drawing and an aria-hidden ball.
 *
 * The cards and gates are the real lists (an ordered list each, in reading order), placed in a CSS 3D
 * scene on wide screens. Their final view is the markup and CSS themselves, so with motion off
 * (reduced motion, before or without GSAP) it simply shows. On small screens and touch the same lists
 * are a plain vertical list. src/site/motion/journey-motion.tsx adds the scroll story. Sizes and
 * placement live in src/index.css ("The journey"), in units of the scene's width (journey-geometry.ts).
 */

export interface JourneyItem {
  title: string;
  body: ReactNode;
}

/** Light and shade on the scene (the ground, the road, soft shadows, the ball). Off: flat tokens only. */
export const JOURNEY_SHADED = true;

/** Text and fills, as theme tokens. Titles go from ink to muted when a waypoint is passed. */
export const JOURNEY_TOKENS = {
  plate: "canvas",
  title: "ink",
  titlePassed: "muted",
  body: "muted",
  caption: "ink",
  number: "ink",
  chip: "canvas",
  chipReached: "accent",
  road: "line-strong",
  roadLine: "accent",
  ball: "ink",
} as const;

/** A waypoint's number, as the old list showed it: 01 to 05. */
export const stepNumber = (i: number) => String(i + 1).padStart(2, "0");

export function Journey({
  heading,
  action,
  steps,
  caption,
  gates,
  shaded = JOURNEY_SHADED,
}: {
  heading: string;
  action?: ReactNode;
  steps: readonly JourneyItem[];
  caption: string;
  gates: readonly JourneyItem[];
  shaded?: boolean;
}) {
  const { stage, reserve, mode, layout } = useJourneyMotion();

  return (
    <section
      aria-labelledby="journey-heading"
      data-journey-mode={mode}
      data-journey-layout={layout}
      data-journey-shaded={shaded ? "" : undefined}
      className="journey overflow-x-clip border-t border-line"
    >
      <div ref={stage} className={cn("page-shell", mode === "pin" ? "py-6" : "py-16 md:py-24 xl:py-32")}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="journey-heading" className="journey-heading display-md max-w-[760px]">
            {heading}
          </h2>
          {action}
        </div>
        <div className={cn("journey-scene", mode === "pin" ? "mt-4" : "mt-12")}>
          <div className="journey-view">
            <div className="journey-tilt" data-journey-tilt="">
              <div className="journey-yaw" data-journey-yaw="">
                <div className="journey-dolly" data-journey-dolly="">
                  {/* The drawing: hidden from assistive technology, and by CSS in the list layout. */}
                  <div aria-hidden="true" className="journey-ground">
                    <div className="journey-ground-plane" />
                    {ROAD_SEGMENTS.map((_, i) => (
                      <div key={i} className="journey-road" data-journey-road={i + 1}>
                        <span className="journey-road-line" />
                      </div>
                    ))}
                  </div>
                  <ol className="journey-stops">
                    {steps.map((step, i) => (
                      <li key={step.title} className="journey-stop" data-journey-stop={i + 1}>
                        <span aria-hidden="true" className="journey-shadow" data-journey-shadow="" />
                        <div className="journey-card" data-journey-card="">
                          <div className="journey-plate" data-journey-plate="">
                            <span aria-hidden="true" className="journey-plate-bg" data-journey-plate-bg="" />
                            <span className="journey-chip">
                              <span aria-hidden="true" className="journey-chip-lime" data-journey-lime="" />
                              <span className="journey-number">{stepNumber(i)}</span>
                            </span>
                            <p className="journey-title">{step.title}</p>
                            <p className="journey-body">{step.body}</p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <div role="group" aria-labelledby="journey-gates-label" className="journey-gates">
                    <div className="journey-caption-anchor">
                      <div className="journey-card" data-journey-caption="">
                        <p id="journey-gates-label" className="journey-caption">
                          {caption}
                        </p>
                      </div>
                    </div>
                    <ol className="journey-gate-list">
                      {gates.map((gate, i) => (
                        <li key={gate.title} className="journey-gate" data-journey-gate={i + 1}>
                          <span aria-hidden="true" className="journey-shadow" data-journey-shadow="" />
                          <div className="journey-card" data-journey-gate-card="">
                            <div className="journey-plate journey-gate-plate" data-journey-gate-plate="">
                              <span aria-hidden="true" className="journey-plate-bg" />
                              <span aria-hidden="true" className="journey-posts" />
                              <h3 className="journey-title">{gate.title}</h3>
                              <p className="journey-body">{gate.body}</p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                  {mode === "pin" && <div aria-hidden="true" className="journey-contact" data-journey-contact="" />}
                  {mode === "pin" && <div aria-hidden="true" className="journey-ball" data-journey-ball="" />}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* The extra scroll the pin plays over (four screens), in place before GSAP loads so nothing
          below moves. Last child, so React never has to insert next to the pinned stage. */}
      {mode === "pin" && <div ref={reserve} {...{ [JOURNEY_RESERVE_ATTR]: "" }} aria-hidden="true" className="h-[400vh]" />}
    </section>
  );
}
