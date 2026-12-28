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
  NUMERAL,
  R,
  RAMP,
  REVIEWED,
  ROADMAP_LIME_CAPS_STAY,
  SLAB,
  SLIP,
  TAG,
  TARGET,
  THREAD,
  TIER,
  VERDICTS,
  WEAKEST,
  columnAt,
  dimensionOf,
  dotAnchor,
  hexCorners,
  noteAnchor,
  polar,
  slabAt,
  slipAt,
  type Point,
} from "./roadmap-geometry";

/**
 * "The roadmap" on the home page: the five steps from invitation to report, the three parts of the
 * assessment, then the Venture Progression Profile, beside the venture profile as a 3D model of
 * hexagonal prisms (a base slab, six towers for the six dimensions, evidence slabs, a plan ramp, tiers
 * in time) that flattens into the profile chart. The words are the home page's own (passed in from
 * home.tsx); this file adds none. The model is hidden from assistive technology: its names and notes
 * say again words that are in the text.
 *
 * Pinned (wide screens, motion on): the model fills the stage and the blocks of text take turns in the
 * side margins, the model keeping clear of the side in use. Without motion on wide screens: the final
 * frame between two columns of text, the profile below. Small screens and touch: a small final frame
 * above a plain list, the profile below. The final frame is the markup and CSS themselves;
 * src/site/motion/roadmap-motion.tsx plays the story to it and on into the profile. Sizes and placement
 * live in src/index.css ("The roadmap"), the numbers in roadmap-geometry.ts.
 */

export interface RoadmapItem {
  title: string;
  body: ReactNode;
}

/** One dimension of the profile: its name and the question it answers. */
export interface RoadmapDimension {
  name: string;
  question: string;
}

/** The Venture Progression Profile, as the home page had it: title, lede, call to action, its chart. */
export interface RoadmapReport {
  title: string;
  body: ReactNode;
  action: ReactNode;
  chart: ReactNode;
  note?: ReactNode;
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
  label: "ink-soft",
  counter: "muted",
  question: "muted-strong",
} as const;

/** A step's number, as the list showed it: 01 to 05. */
export const stepNumber = (i: number) => String(i + 1).padStart(2, "0");

/** The sides an outline or a cohort cell needs: only these face the camera while they show. */
export const FRONT_SIDES = [5, 0, 1] as const;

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
 * A hexagonal prism: side faces and a top, `r` units from centre to corner and `h` units high, standing
 * on its centre. Sides alternate the mid and dark tones; the top is lit. `sides` leaves out the ones that
 * never face the camera; `hidden` hides every face in the final frame (the story shows them on the way).
 */
export function Prism({
  r,
  h,
  place,
  look = "solid",
  hidden,
  sides = [0, 1, 2, 3, 4, 5],
  cap,
  ...data
}: { r: number; h: number; place?: Point & { z?: number }; look?: Look; hidden?: boolean; sides?: readonly number[]; cap?: number } & Data) {
  const face = cn("rp-face", hidden && "rp-hidden");
  const size = { ["--r" as string]: r, ["--h" as string]: h } as CSSProperties;
  return (
    <div className={cn("rp-prism", `rp-${look}`)} style={{ ...size, ...(place ? at(place.x, place.y, place.z ?? 0) : {}) }} {...data}>
      {[...sides].sort((a, b) => a - b).map((k) => (
        <i key={k} className={cn(face, "rp-side", `rp-side-${k}`, k % 2 ? "rp-mid" : "rp-dark")} />
      ))}
      <svg className={cn(face, "rp-top")} viewBox="-1 -1 2 2" focusable="false">
        <polygon points={HEX} />
      </svg>
      {cap !== undefined && (
        // The tower's lime cap (the invitation it grew from): a second top face just over its own (CAP.lift).
        <svg className={cn("rp-face rp-top rp-cap", !ROADMAP_LIME_CAPS_STAY && "rp-hidden")} data-rp-cap={cap} viewBox="-1 -1 2 2" focusable="false">
          <polygon points={HEX} />
        </svg>
      )}
    </div>
  );
}

/** A column (one dimension). The venture's own are stood up, stretched to their height along z (only a
 *  transform can change it) and laid back down; the outlines are drawn at their height. */
function Column({ i, profile, look, stretch }: { i: number; profile: readonly number[]; look?: Look; stretch?: boolean }) {
  const c = columnAt(i);
  if (!stretch) return <Prism r={COLUMN.r} h={profile[i]! * NOTCH} place={{ ...c, z: SLAB }} look={look} sides={FRONT_SIDES} />;
  // The venture's tower, with its lime cap.
  return (
    <div className="rp-at" data-rp-column={i} style={at(c.x, c.y, SLAB, "rotateX(-90deg)")}>
      <div className="rp-stretch" data-rp-stretch={i}>
        <div className="rp-flat">
          <Prism r={COLUMN.r} h={NOTCH} cap={i} />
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
        <i className="rp-face rp-panel rp-slab rp-slab-hollow rp-hidden" data-rp-face="hollow" />
      </div>
    </div>
  );
}

/** An earlier checkpoint: the base slab and six columns at that checkpoint's heights, as outlines. */
function Ghost({ profile, ...data }: { profile: readonly number[] } & Data) {
  return (
    <div className="rp-group" {...data}>
      <Prism r={R} h={SLAB} look="ghost" sides={FRONT_SIDES} />
      {DIMENSIONS.map((i) => (
        <Column key={i} i={i} profile={profile} look="ghost" />
      ))}
    </div>
  );
}

/** A billboard: turned back by the timeline (and the CSS at rest) to face the viewer whatever the camera does. */
function Billboard({ place, children, ...data }: { place: Point & { z: number }; children: ReactNode } & Data) {
  return (
    <div className="rp-at" style={at(place.x, place.y, place.z)}>
      <div className="rp-bill" {...data}>
        {children}
      </div>
    </div>
  );
}

/** A tier's name: plain text over the middle of its plate's back edge. */
function Note({ k, name }: { k: number; name: string }) {
  return (
    <Billboard place={noteAnchor(k, -1)} data-rp-note={k} data-rp-bill={`note-${k}`}>
      <span className="rp-face rp-tiername">{name}</span>
    </Billboard>
  );
}

/** An invitation: a small lime hexagon for a cell (0 the centre's, j + 1 outer cell j's). The timeline puts it
 *  on its cell and moves it with the cell; without motion it is not shown. */
function Tag({ i }: { i: number }) {
  return (
    <svg className="rp-face rp-tag rp-hidden" data-rp-tag={i} viewBox="-1 -1 2 2" focusable="false">
      <polygon points={HEX} />
    </svg>
  );
}

/** The model, decorative. At rest it shows the final frame. `names` are the six dimensions in the
 *  framework's order; `tiers` the three checkpoints. */
export function RoadmapObject({ names, tiers }: { names: readonly string[]; tiers: readonly string[] }) {
  const slip = slipAt();
  const weak = columnAt(WEAKEST);
  return (
    <div aria-hidden="true" className="roadmap-object" data-roadmap-object="">
      <div className="rp-view">
        {/* Three layers under one camera, each its own 3D context, painted in order: the floor (the ground,
            the cohort's cells, the venture's base, the outlined tiers), then everything standing on it, then
            the billboards (names and notes), which nothing may hide. */}
        <div className="rp-camera" data-rp="camera" data-rp-layer="floor">
          <div className="rp-spin" data-rp="spin">
            <i className="rp-ground" />
            {/* Step 1: the cohort rises out of the ground, numbered, an invitation on each; in step 2 each
                cell travels to a corner of the base, its invitation growing over its top, and becomes a tower
                with a lime cap. */}
            {CELLS.slice(1).map((c, j) => {
              const mark = polar(30 + 60 * j, NUMERAL.at);
              return (
                <div key={j} className="rp-at" style={at(c.x, c.y)}>
                  <div className="rp-mover" data-rp-cell={j + 1}>
                    <Prism r={CELL_R} h={SLAB} hidden sides={FRONT_SIDES} />
                    <div className="rp-at" style={at(mark.x, mark.y, SLAB + NUMERAL.lift)}>
                      <span className="rp-face rp-numeral rp-hidden">{dimensionOf(j) + 1}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="rp-group" data-rp="solid">
              <div className="rp-mover" data-rp="base">
                <Prism r={R} h={SLAB} />
              </div>
            </div>
            {/* Step 5: the earlier checkpoints, as outlines. */}
            <Ghost profile={REVIEWED} data-rp-ghost={1} />
            <Ghost profile={MIDLINE} data-rp-ghost={2} data-rp-midline="" />
          </div>
        </div>
        <div className="rp-camera" data-rp="camera" data-rp-layer="model">
          <div className="rp-spin" data-rp="spin">
            {/* Step 1's invitations, one on each cell: each rides its cell and becomes its tower's lime cap. */}
            {CELLS.map((_, i) => (
              <Tag key={i} i={i} />
            ))}
            {/* Steps 2 to 4 happen on the venture itself (the centre cell); in step 5 it rises to the Endline. */}
            <div className="rp-group" data-rp="solid">
              {DIMENSIONS.map((i) => (
                <Column key={i} i={i} profile={ENDLINE} stretch />
              ))}
              {DIMENSIONS.map((i) => (
                <Slab key={i} i={i} />
              ))}
              <div className="rp-at" style={at(slip.x, slip.y, SLAB + SLIP.lift, `rotate(${60 * SLIP.side}deg)`)}>
                <div className="rp-mover" data-rp="slip">
                  <i className="rp-face rp-panel rp-slip rp-hidden">
                    <i className="rp-rule" />
                    <i className="rp-rule" />
                    <i className="rp-clip" />
                  </i>
                </div>
              </div>
              <div className="rp-at" style={at(FLAG.x, FLAG.y, SLAB)}>
                <div className="rp-mover" data-rp="flag">
                  <svg className="rp-face rp-flag rp-hidden" viewBox={`0 0 ${FLAG.width} ${FLAG.height}`} focusable="false">
                    <line x1={2} y1={FLAG.height} x2={2} y2={1} />
                    <path d={`M3 2 H${FLAG.width - 1} V${FLAG.height / 2} L${FLAG.width / 2 + 1} ${FLAG.height / 2 - 5} L3 ${FLAG.height / 2} Z`} />
                  </svg>
                </div>
              </div>
              <Prism r={COLUMN.r + 4} h={TARGET * NOTCH} place={{ ...weak, z: SLAB }} look="target" hidden data-rp="target" />
              {RAMP.map((step, i) => (
                <div key={i} className="rp-at" style={at(weak.x, weak.y, step.z)}>
                  <div className="rp-mover" data-rp-ramp={i}>
                    <Prism r={step.r} h={step.h} look="lime" hidden sides={[4, 5, 0, 1]} />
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
        <div className="rp-camera" data-rp="camera" data-rp-layer="labels">
          <div className="rp-spin" data-rp="spin">
            {/* The Benchmark's name and the line's dot on it; the Midline's ride the Midline; the rest ride the venture. */}
            <Note k={0} name={tiers[0]!} />
            <Billboard place={dotAnchor(0, -1)} data-rp-dot={0} data-rp-bill="dot-0">
              <i className="rp-face rp-linedot" />
            </Billboard>
            <div className="rp-group" data-rp-midline="">
              <Note k={1} name={tiers[1]!} />
              <Billboard place={dotAnchor(1, -1)} data-rp-dot={1} data-rp-bill="dot-1">
                <i className="rp-face rp-linedot" />
              </Billboard>
            </div>
            <div className="rp-group" data-rp="solid">
              {DIMENSIONS.map((i) => {
                const c = columnAt(i);
                return (
                  <div key={i} className="rp-at" style={at(c.x, c.y, SLAB + ENDLINE[i]! * NOTCH)}>
                    <div className="rp-mover" data-rp-label={i}>
                      <div className="rp-bill" data-rp-bill={`tower-${i}`}>
                        <span className="rp-face rp-mark rp-number rp-hidden">{dimensionOf(i) + 1}</span>
                        <span className="rp-face rp-mark rp-name rp-hidden">{names[dimensionOf(i)]}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              <Note k={2} name={tiers[2]!} />
              <Billboard place={dotAnchor(2, -1)} data-rp-dot={2} data-rp-bill="dot-2">
                <i className="rp-face rp-linedot" />
              </Billboard>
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
  dimensions,
  tiers,
  report,
  shaded = ROADMAP_SHADED,
}: {
  heading: string;
  action?: ReactNode;
  steps: readonly RoadmapItem[];
  caption: string;
  items: readonly RoadmapItem[];
  dimensions: readonly RoadmapDimension[];
  tiers: readonly string[];
  report: RoadmapReport;
  shaded?: boolean;
}) {
  const { stage, reserve, mode, layout, shape } = useRoadmapMotion();
  const first = steps.length + 2;
  const portrait = mode === "pin" && shape === "portrait";
  const head = (
    <div className="roadmap-head flex flex-wrap items-end justify-between gap-6">
      <h2 id="roadmap-heading" className="roadmap-heading display-md max-w-[760px]">
        {heading}
      </h2>
      {action}
    </div>
  );

  const story = (
    <section
      aria-labelledby="roadmap-heading"
      data-roadmap-mode={mode}
      data-roadmap-layout={layout}
      data-roadmap-shaded={shaded ? "" : undefined}
      className="roadmap overflow-x-clip"
    >
      {/* In portrait the heading comes first and scrolls by; the stage is the scene over its text. */}
      {portrait && (
        <div data-stage-intro="" className="page-shell">
          {head}
        </div>
      )}
      <div ref={stage} className={cn("roadmap-stage page-shell", mode === "pin" ? "py-4" : "py-16 md:py-24 xl:py-32")}>
        {portrait ? null : head}
        <div className="roadmap-body">
          <RoadmapObject names={dimensions.map((d) => d.name)} tiers={tiers} />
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
          {/* The Venture Progression Profile: the chart the model flattens into, the six dimensions in the
              framework's order (each lights its corner of the chart), then the profile's own block. */}
          <div className="roadmap-report">
            <figure className="roadmap-chart" data-roadmap-chart="">
              <div className="roadmap-chart-art">
                {report.chart}
                {/* The active dimension's name in ink: the same chart again with only its names shown, each
                    faded in over the muted one while its block shows. */}
                <div aria-hidden="true" className="roadmap-chart-names">
                  {report.chart}
                </div>
                <span aria-hidden="true" className="roadmap-vertices">
                  {dimensions.map((d, i) => (
                    <i key={d.name} className="roadmap-vertex" data-roadmap-vertex={i} />
                  ))}
                </span>
              </div>
              {report.note ? <figcaption className="roadmap-chart-note">{report.note}</figcaption> : null}
            </figure>
            <ol className="roadmap-dimensions">
              {dimensions.map((d, i) => (
                <li key={d.name} className="roadmap-block roadmap-dimension" data-roadmap-block={first + i}>
                  <div className="roadmap-text" data-roadmap-text="">
                    <span aria-hidden="true" className="roadmap-counter">{`${stepNumber(i)} / ${stepNumber(dimensions.length - 1)}`}</span>
                    <p className="roadmap-title">{d.name}</p>
                    <p className="roadmap-copy">{d.question}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div role="group" aria-labelledby="roadmap-report" className="roadmap-block roadmap-closing" data-roadmap-block={first + dimensions.length}>
              <div className="roadmap-text" data-roadmap-text="">
                <h3 id="roadmap-report" className="roadmap-caption">
                  {report.title}
                </h3>
                <p className="roadmap-copy">{report.body}</p>
                {portrait ? null : <div className="roadmap-action">{report.action}</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* The extra scroll the pin plays over (twelve screens), in place before GSAP loads so nothing
          below moves. Last child, so React never has to insert next to the pinned stage. */}
      {mode === "pin" && <div ref={reserve} {...{ [ROADMAP_RESERVE_ATTR]: "" }} aria-hidden="true" className="h-[1200vh]" />}
    </section>
  );
  // In portrait the last block's buttons follow the stage, so its words have the room below the chart. They
  // stand after the section: a stage held by CSS is held until its section ends.
  return portrait ? (
    <>
      {story}
      <div className="roadmap-after page-shell">{report.action}</div>
    </>
  ) : (
    story
  );
}
