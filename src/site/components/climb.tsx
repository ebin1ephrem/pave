import { useRef } from "react";
import { cn } from "@/lib/utils";
import { CLIMB_RESERVE_ATTR, useClimbMotion } from "@/site/motion/climb-motion";

/**
 * "The climb" on the home page: nine numbered slabs drawn as a flat isometric staircase.
 * Numbers only: no stage names or stage content on public pages.
 *
 * The finished staircase is the markup itself, so with motion off (reduced motion, before or
 * without GSAP) it simply shows. src/site/motion/climb-motion.tsx adds the scroll motion.
 */

export const CLIMB_HEADING = "Nine stages. Six dimensions.";
export const CLIMB_SENTENCE = "Every startup in every program is assessed the same way, across six dimensions and nine stages.";
export const CLIMB_SR_TEXT = "Nine stages, numbered 1 to 9";
/** The one block in the accent colour. */
export const ACCENT_STEP = 4;
export const STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** Fills, as theme tokens. The numbers sit on the riser (front) face: ink on subtle, or ink on accent. */
export const CLIMB_FACES = { top: "canvas", riser: "subtle", side: "line-strong", accent: "accent", number: "ink", edge: "ink" } as const;

// Isometric projection of (x: depth, y: run, z: height) to the screen.
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;
const DEPTH = 112;
const RUN = 64;
const RISE = 34;
const PAD = 8;

type Point = readonly [number, number];
const project = (x: number, y: number, z: number): Point => [(x - y) * COS, (x + y) * SIN - z];
const points = (ps: Point[]) => ps.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");
const round = (n: number) => Math.round(n * 100) / 100;

export interface ClimbSlab {
  step: number;
  top: string;
  riser: string;
  side: string;
  /** The centre of the riser face, where the number sits. */
  label: Point;
}

/** The nine slabs; slab n rises one step above slab n - 1 and sits one run further back. */
export function climbGeometry(): { slabs: ClimbSlab[]; viewBox: string; width: number; height: number } {
  const slabs = STEPS.map((step) => {
    const i = step - 1;
    const y0 = -(i + 1) * RUN;
    const y1 = -i * RUN;
    const z0 = i * RISE;
    const z1 = (i + 1) * RISE;
    return {
      step,
      top: points([project(0, y0, z1), project(DEPTH, y0, z1), project(DEPTH, y1, z1), project(0, y1, z1)]),
      riser: points([project(0, y1, z0), project(DEPTH, y1, z0), project(DEPTH, y1, z1), project(0, y1, z1)]),
      side: points([project(DEPTH, y0, z0), project(DEPTH, y1, z0), project(DEPTH, y1, z1), project(DEPTH, y0, z1)]),
      label: project(DEPTH / 2, y1, (z0 + z1) / 2),
    };
  });
  const minX = 0 - PAD;
  const maxX = (DEPTH + STEPS.length * RUN) * COS + PAD;
  const minY = -STEPS.length * RUN * SIN - STEPS.length * RISE - PAD;
  const maxY = DEPTH * SIN + PAD;
  const width = round(maxX - minX);
  const height = round(maxY - minY);
  return { slabs, viewBox: `${round(minX)} ${round(minY)} ${width} ${height}`, width, height };
}

const GEOMETRY = climbGeometry();
const EDGE = "stroke-ink [stroke-linejoin:round] [stroke-width:1.25] [vector-effect:non-scaling-stroke]";

export function ClimbStaircase() {
  const { slabs, viewBox } = GEOMETRY;
  // Painted from the back (9) to the front (1), so nearer slabs cover the edges of farther ones.
  return (
    <svg aria-hidden="true" focusable="false" viewBox={viewBox} className="block h-auto w-full max-w-[560px] lg:max-h-[68vh]">
      {[...slabs].reverse().map(({ step, top, riser, side, label }) => (
        <g key={step} data-climb-step={step}>
          <polygon points={top} className={cn("fill-canvas", EDGE)} />
          <polygon points={side} className={cn("fill-line-strong", EDGE)} />
          <polygon points={riser} className={cn("fill-subtle", EDGE)} />
          {step === ACCENT_STEP && (
            <g data-climb-accent="">
              <polygon points={top} className={cn("fill-accent", EDGE)} />
              <polygon points={riser} className={cn("fill-accent", EDGE)} />
            </g>
          )}
          <text
            transform={`matrix(${round(COS)} ${SIN} 0 1 ${round(label[0])} ${round(label[1])})`}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-ink font-display text-[15px] font-semibold tabular-nums"
          >
            {step}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function Climb() {
  const stage = useRef<HTMLDivElement>(null);
  const reserve = useRef<HTMLDivElement>(null);
  const { mode } = useClimbMotion(stage, reserve);

  return (
    <section aria-labelledby="climb-heading" data-climb-mode={mode} className="border-t border-line">
      <div ref={stage} className="page-shell grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <div className="max-w-[520px]">
          <h2 id="climb-heading" className="display-md">
            {CLIMB_HEADING}
          </h2>
          <p className="lede mt-5">{CLIMB_SENTENCE}</p>
        </div>
        <div className="flex justify-center lg:justify-end">
          <p className="sr-only">{CLIMB_SR_TEXT}</p>
          <ClimbStaircase />
        </div>
      </div>
      {/* The extra scroll the pin plays over, in place before GSAP loads so nothing below moves.
          Last child, so React never has to insert next to the pinned stage. */}
      {mode === "pin" && <div ref={reserve} {...{ [CLIMB_RESERVE_ATTR]: "" }} aria-hidden="true" className="h-screen" />}
    </section>
  );
}
