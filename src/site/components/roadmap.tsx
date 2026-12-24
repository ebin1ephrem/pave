import { type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ROADMAP_RESERVE_ATTR, useRoadmapMotion } from "@/site/motion/roadmap-motion";
import {
  CELLS,
  CELL_R,
  COLUMN,
  DIMENSIONS,
  ENDLINE,
  FLAG,
  MIDLINE,
  NOTCH,
  OVERRIDDEN,
  R,
  RAMP,
  REVIEWED,
  SLAB,
  SLIP,
  TAG,
  TARGET,
  THREAD,
  VERDICTS,
  WEAKEST,
  columnAt,
  hexCorners,
  slabAt,
  type Point,
} from "./roadmap-geometry";

/**
 * "The roadmap" on the home page: the five steps from invitation to report, then the three parts of
 * the assessment, beside the venture profile as a 3D model of hexagonal prisms (a base slab, six
 * columns for the six dimensions, evidence slabs, a plan ramp, tiers in time). The words are the home
 * page's own (passed in from home.tsx); this file adds none. The model has no text and is hidden from
 * assistive technology.
 *
 * Pinned (wide screens, motion on): the model fills the stage and the six blocks of text take turns in
 * the side margins, the model keeping clear of the side in use. Without motion on wide screens: the
 * final frame between two columns of text. Small screens and touch: a small final frame above a plain
 * list. The final frame is the markup and CSS themselves; src/site/motion/roadmap-motion.tsx plays the
 * story to it. Sizes and placement live in src/index.css ("The roadmap"), the numbers in
 * roadmap-geometry.ts.
 */

export interface RoadmapItem {
  title: string;
  body: ReactNode;
}

/** The prisms' three tones (lit top, mid and dark sides) and the soft ground shadow. Off: flat tokens. */
export const ROADMAP_SHADED = true;

/** Text and fills, as theme tokens. Lime is only ever a fill behind ink, or a drawn line. */
export const ROADMAP_TOKENS = {
  background: "canvas",
  title: "ink",
  body: "muted",
  caption: "ink",
  chip: "accent",
  number: "ink",
} as const;

/** A step's number, as the list showed it: 01 to 05. */
export const stepNumber = (i: number) => String(i + 1).padStart(2, "0");

const n = (v: number) => Math.round(v * 100) / 100;
/** A fixed place in object space, as an inline transform in units. Only on elements GSAP never animates. */
const at = (x: number, y: number, z = 0, then = ""): CSSProperties => ({
  transform: `translate3d(calc(${n(x)} * var(--u)), calc(${n(y)} * var(--u)), calc(${n(z)} * var(--u)))${then ? ` ${then}` : ""}`,
});
const HEX = hexCorners(1)
  .map((p) => `${p.x},${p.y}`)
  .join(" ");

type Look = "solid" | "lime" | "ghost" | "target";
type Data = Record<`data-${string}`, string | number>;

/**
 * A hexagonal prism: six side faces and a top, `r` units from centre to corner and `h` units high,
 * standing on its centre. Sides alternate the mid and dark tones; the top is lit. `hidden` hides every
 * face in the final frame (the story shows them on the way).
 */
export function Prism({ r, h, place, look = "solid", hidden, ...data }: { r: number; h: number; place?: Point & { z?: number }; look?: Look; hidden?: boolean } & Data) {
  const face = cn("rp-face", hidden && "rp-hidden");
  const size = { ["--r" as string]: r, ["--h" as string]: h } as CSSProperties;
  return (
    <div className={cn("rp-prism", `rp-${look}`)} style={{ ...size, ...(place ? at(place.x, place.y, place.z ?? 0) : {}) }} {...data}>
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <i key={k} className={cn(face, "rp-side", `rp-side-${k}`, k % 2 ? "rp-mid" : "rp-dark")} />
      ))}
      <svg className={cn(face, "rp-top")} viewBox="-1 -1 2 2" focusable="false">
        <polygon points={HEX} />
      </svg>
    </div>
  );
}

/** A column (one dimension). The venture's own are stood up, stretched to their height along z (only a
 *  transform can change it) and laid back down; the outlines are drawn at their height. */
function Column({ i, profile, look, stretch }: { i: number; profile: readonly number[]; look?: Look; stretch?: boolean }) {
  const c = columnAt(i);
  if (!stretch) return <Prism r={COLUMN.r} h={profile[i]! * NOTCH} place={{ ...c, z: SLAB }} look={look} />;
  return (
    <div className="rp-at" data-rp-column={i} style={at(c.x, c.y, SLAB, "rotateX(-90deg)")}>
      <div className="rp-stretch" data-rp-stretch={i}>
        <div className="rp-flat">
          <Prism r={COLUMN.r} h={NOTCH} />
        </div>
      </div>
    </div>
  );
}

/** One evidence slab on column i: three faces (as uploaded, accepted, weak), cross-faded. */
function Slab({ i }: { i: number }) {
  const p = slabAt(i);
  const verdict = VERDICTS[i];
  return (
    <div className="rp-at" style={at(p.x, p.y, SLAB)}>
      <div className="rp-mover" data-rp-slab={i} data-rp-verdict={verdict}>
        <i className="rp-face rp-panel rp-slab rp-slab-neutral rp-hidden" data-rp-face="neutral" />
        <i className={cn("rp-face rp-panel rp-slab rp-slab-lime", verdict !== "accepted" && "rp-hidden")} data-rp-face="lime" />
        <i className={cn("rp-face rp-panel rp-slab rp-slab-hollow", verdict !== "weak" && "rp-hidden")} data-rp-face="hollow" />
      </div>
    </div>
  );
}

/** An earlier checkpoint: the base slab and six columns at that checkpoint's heights, as outlines. */
function Ghost({ profile, ...data }: { profile: readonly number[] } & Data) {
  return (
    <div className="rp-group" {...data}>
      <Prism r={R} h={SLAB} look="ghost" />
      {DIMENSIONS.map((i) => (
        <Column key={i} i={i} profile={profile} look="ghost" />
      ))}
    </div>
  );
}

/** The model, decorative. At rest it shows the final frame. */
export function RoadmapObject() {
  const slip = slabAt(OVERRIDDEN);
  const weak = columnAt(WEAKEST);
  return (
    <div aria-hidden="true" className="roadmap-object" data-roadmap-object="">
      <div className="rp-view">
        {/* Two layers under one camera: the floor (the ground, the cohort's slabs, the venture's base and the outlined
            tiers), then everything standing on it. Each is its own 3D context, painted in order, so the
            base's large top face can never be sorted over the columns on it (the camera is always above). */}
        <div className="rp-camera" data-rp="camera" data-rp-layer="floor">
          <div className="rp-spin" data-rp="spin">
            <i className="rp-ground" />
            {/* Step 1: the cohort rises (as slabs on the floor) out of the ground; each startup gets an invitation. */}
            {CELLS.slice(1).map((c, i) => (
              <div key={i} className="rp-at" style={at(c.x, c.y)}>
                <div className="rp-mover" data-rp-cell={i + 1}>
                  <Prism r={CELL_R} h={SLAB} hidden />
                </div>
              </div>
            ))}
            <div className="rp-group" data-rp="solid">
              <div className="rp-mover" data-rp="base">
                <Prism r={R} h={SLAB} />
              </div>
            </div>
            {/* Step 5: the earlier checkpoints, as outlines. */}
            <Ghost profile={REVIEWED} data-rp-ghost={1} />
            <Ghost profile={MIDLINE} data-rp-ghost={2} />
          </div>
        </div>
        <div className="rp-camera" data-rp="camera" data-rp-layer="model">
          <div className="rp-spin" data-rp="spin">
            {CELLS.map((c, i) => (
              <div key={i} className="rp-at" style={at(c.x, c.y, SLAB + TAG.lift)}>
                <svg className="rp-face rp-tag rp-hidden" data-rp-tag={i} viewBox="-1 -1 2 2" focusable="false">
                  <polygon points={HEX} />
                </svg>
              </div>
            ))}
            {/* Steps 2 to 4 happen on the venture itself (the centre cell); in step 5 it rises to the Endline. */}
            <div className="rp-group" data-rp="solid">
              {DIMENSIONS.map((i) => (
                <Column key={i} i={i} profile={ENDLINE} stretch />
              ))}
              {DIMENSIONS.map((i) => (
                <Slab key={i} i={i} />
              ))}
              <div className="rp-at" style={at(slip.x + SLIP.dx, slip.y, SLAB)}>
                <div className="rp-mover" data-rp="slip">
                  <i className="rp-face rp-panel rp-slip" />
                </div>
              </div>
              <div className="rp-at" style={at(FLAG.x, FLAG.y, SLAB)}>
                <div className="rp-mover" data-rp="flag">
                  <svg className="rp-face rp-flag" viewBox={`0 0 ${FLAG.width} ${FLAG.height}`} focusable="false">
                    <line x1={2} y1={FLAG.height} x2={2} y2={1} />
                    <path d={`M3 2 H${FLAG.width - 1} V${FLAG.height / 2} L${FLAG.width / 2 + 1} ${FLAG.height / 2 - 5} L3 ${FLAG.height / 2} Z`} />
                  </svg>
                </div>
              </div>
              <Prism r={COLUMN.r + 4} h={TARGET * NOTCH} place={{ ...weak, z: SLAB }} look="target" hidden data-rp="target" />
              {RAMP.map((step, i) => (
                <div key={i} className="rp-at" style={at(weak.x, weak.y, step.z)}>
                  <div className="rp-mover" data-rp-ramp={i}>
                    <Prism r={step.r} h={step.h} look="lime" hidden />
                  </div>
                </div>
              ))}
            </div>
            {/* Step 5: the line through the weakest column of all three tiers. */}
            <div className="rp-at" style={at(THREAD.x, THREAD.y, THREAD.z, "rotateX(-90deg)")}>
              <i className="rp-face rp-thread" data-rp="thread" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Roadmap({
  heading,
  action,
  steps,
  caption,
  items,
  shaded = ROADMAP_SHADED,
}: {
  heading: string;
  action?: ReactNode;
  steps: readonly RoadmapItem[];
  caption: string;
  items: readonly RoadmapItem[];
  shaded?: boolean;
}) {
  const { stage, reserve, mode, layout } = useRoadmapMotion();

  return (
    <section
      aria-labelledby="roadmap-heading"
      data-roadmap-mode={mode}
      data-roadmap-layout={layout}
      data-roadmap-shaded={shaded ? "" : undefined}
      className="roadmap overflow-x-clip border-t border-line"
    >
      <div ref={stage} className={cn("roadmap-stage page-shell", mode === "pin" ? "py-4" : "py-16 md:py-24 xl:py-32")}>
        <div className="roadmap-head flex flex-wrap items-end justify-between gap-6">
          <h2 id="roadmap-heading" className="roadmap-heading display-md max-w-[760px]">
            {heading}
          </h2>
          {action}
        </div>
        <div className="roadmap-body">
          <RoadmapObject />
          <ol className="roadmap-steps">
            {steps.map((step, i) => (
              <li key={step.title} className="roadmap-block" data-roadmap-block={i + 1}>
                <div className="roadmap-text" data-roadmap-text="">
                  <span className="roadmap-chip">{stepNumber(i)}</span>
                  <p className="roadmap-title">{step.title}</p>
                  <p className="roadmap-copy">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div role="group" aria-labelledby="roadmap-caption" className="roadmap-block roadmap-closing" data-roadmap-block={steps.length + 1}>
            <div className="roadmap-text" data-roadmap-text="">
              <p id="roadmap-caption" className="roadmap-caption">
                {caption}
              </p>
              <ol className="roadmap-items">
                {items.map((item) => (
                  <li key={item.title}>
                    <h3 className="roadmap-item-title">{item.title}</h3>
                    <p className="roadmap-item-copy">{item.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
      {/* The extra scroll the pin plays over (six screens), in place before GSAP loads so nothing
          below moves. Last child, so React never has to insert next to the pinned stage. */}
      {mode === "pin" && <div ref={reserve} {...{ [ROADMAP_RESERVE_ATTR]: "" }} aria-hidden="true" className="h-[600vh]" />}
    </section>
  );
}
