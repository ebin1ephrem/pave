import { forwardRef } from "react";

/**
 * P, drawn as an SVG rig: the letter P is the body, the bowl's counter is a cream face plate with two
 * eyes, eyebrows and a mouth (a closed smile, a flat line, or an open mouth with a lime tongue),
 * stubby arms with lime hands that pivot at the shoulders, small feet and a ground shadow.
 *
 * Decorative (aria-hidden): everything P says is also written on the page. No CSS animation: the
 * parts carry data-p-* hooks and only GSAP (p-motion.ts) moves them, with transform and opacity.
 * Parts GSAP turns sit inside a placed group, so their own transform starts at none.
 *
 * Colours are tokens only. All depth (gradients, the rim light, the sheen, the shade under the bowl,
 * the soft ground shadow) is in P_SHADING; with P_SHADED false P is drawn in flat tokens.
 */
export const P_SHADED = true;

/** The drawing's coordinate box: the body's feet stand at y 390; arms and hops reach outside it. */
export const P_VIEWBOX = { x: 40, y: 20, width: 280, height: 400 } as const;
/** The point the body leans and squashes about: between the feet, on the ground. */
export const P_PIVOT = { x: 155, y: 390 } as const;

const ID = "pave-p";
const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, var(--color-${a}) ${pct}%, ${b})`;

type Paint = Record<"body" | "arm" | "hand" | "foot" | "face" | "faceEdge" | "eye" | "eyeEdge" | "pupil" | "glint" | "lid" | "stroke" | "tongue" | "ground", string>;

/** Flat paint: tokens only, no gradients, no shadows. */
const FLAT: Paint = {
  body: "var(--color-ink)",
  arm: "var(--color-ink-2)",
  hand: "var(--color-accent)",
  foot: "var(--color-ink)",
  face: "var(--color-canvas)",
  faceEdge: mix("ink", 18, "transparent"),
  eye: "var(--color-canvas)",
  eyeEdge: mix("ink", 20, "transparent"),
  pupil: "var(--color-ink)",
  glint: "var(--color-canvas)",
  lid: "var(--color-ink-3)",
  stroke: "var(--color-ink)",
  tongue: "var(--color-accent)",
  ground: "none",
};

/**
 * Depth, in one block (approved for P only). Each colour is a token, or a token mixed with another
 * token or with transparent. P_SHADED false drops the whole block.
 */
export const P_SHADING = {
  paint: { ...FLAT, body: `url(#${ID}-body)`, hand: `url(#${ID}-hand)`, face: `url(#${ID}-face)`, ground: `url(#${ID}-ground)` } as Paint,
  gradients: {
    body: [
      [0, mix("ink", 75, "var(--color-canvas)")],
      [0.35, mix("ink", 94, "var(--color-canvas)")],
      [1, "var(--color-ink)"],
    ],
    rim: [
      [0, mix("canvas", 55, "transparent")],
      [0.35, mix("canvas", 0, "transparent")],
    ],
    face: [
      [0, mix("line", 92, "var(--color-ink-3)")],
      [0.28, mix("subtle", 60, "var(--color-canvas)")],
      [1, mix("line", 96, "var(--color-canvas)")],
    ],
    under: [
      [0, mix("ink", 50, "transparent")],
      [1, mix("ink", 0, "transparent")],
    ],
    ground: [
      [0, mix("ink", 34, "transparent")],
      [1, mix("ink", 0, "transparent")],
    ],
    hand: [
      [0, mix("accent", 35, "var(--color-canvas)")],
      [0.5, "var(--color-accent)"],
      [1, mix("accent", 72, "var(--color-ink)")],
    ],
  },
  sheen: mix("canvas", 16, "transparent"),
} as const;

type Stops = readonly (readonly [number, string])[];
const stops = (list: Stops) => list.map(([offset, color]) => <stop key={offset} offset={offset} style={{ stopColor: color }} />);

const BODY_PATH = "M148 64H212A92 92 0 0 1 212 248H190V362Q190 390 162 390H148Q120 390 120 362V92Q120 64 148 64Z";

function Arm({ side, at, paint }: { side: "L" | "R"; at: number; paint: Paint }) {
  return (
    <g transform={`translate(${at} 278)`}>
      <g data-p-part={`arm${side}`}>
        <rect x={-9} y={0} width={18} height={58} rx={9} style={{ fill: paint.arm }} />
        <circle cx={0} cy={62} r={12} style={{ fill: paint.hand }} />
      </g>
    </g>
  );
}

function Eye({ side, cx, paint }: { side: "L" | "R"; cx: number; paint: Paint }) {
  return (
    <g>
      <ellipse cx={cx} cy={152} rx={15} ry={18} style={{ fill: paint.eye, stroke: paint.eyeEdge }} />
      <g clipPath={`url(#${ID}-clip${side})`}>
        <g data-p-part="pupil">
          <circle cx={cx} cy={154} r={9} style={{ fill: paint.pupil }} />
          <circle cx={cx - 3} cy={150} r={3} style={{ fill: paint.glint }} />
        </g>
        {/* Shut when scaled to full height from its top; open (scaleY 0) once GSAP has set the pose. */}
        <rect data-p-part="lid" x={cx - 17} y={130} width={34} height={36} style={{ fill: paint.lid }} />
      </g>
    </g>
  );
}

export const PCharacter = forwardRef<SVGSVGElement, { shaded?: boolean; className?: string }>(function PCharacter({ shaded = P_SHADED, className }, ref) {
  const paint = shaded ? P_SHADING.paint : FLAT;
  const g = P_SHADING.gradients;
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      focusable="false"
      className={className}
      viewBox={`${P_VIEWBOX.x} ${P_VIEWBOX.y} ${P_VIEWBOX.width} ${P_VIEWBOX.height}`}
      overflow="visible"
      data-p-shaded={shaded ? "" : undefined}
    >
      <defs>
        <clipPath id={`${ID}-clipbody`}>
          <path d={BODY_PATH} />
        </clipPath>
        <clipPath id={`${ID}-clipL`}>
          <ellipse cx={187} cy={152} rx={15} ry={18} />
        </clipPath>
        <clipPath id={`${ID}-clipR`}>
          <ellipse cx={240} cy={152} rx={15} ry={18} />
        </clipPath>
        {shaded ? (
          <>
            <linearGradient id={`${ID}-body`} x1="0" y1="0" x2="1" y2="1">{stops(g.body)}</linearGradient>
            <linearGradient id={`${ID}-rim`} x1="0" y1="0" x2="1" y2="1">{stops(g.rim)}</linearGradient>
            <linearGradient id={`${ID}-face`} x1="0" y1="0" x2="0" y2="1">{stops(g.face)}</linearGradient>
            <linearGradient id={`${ID}-under`} x1="0" y1="0" x2="0" y2="1">{stops(g.under)}</linearGradient>
            <radialGradient id={`${ID}-ground`}>{stops(g.ground)}</radialGradient>
            <radialGradient id={`${ID}-hand`} cx="0.35" cy="0.3">{stops(g.hand)}</radialGradient>
          </>
        ) : null}
      </defs>

      <ellipse data-p-part="ground" cx={200} cy={396} rx={95} ry={14} style={{ fill: paint.ground }} />

      <g data-p-part="body">
        <Arm side="L" at={128} paint={paint} />
        <Arm side="R" at={182} paint={paint} />
        <rect data-p-part="footL" x={128} y={384} width={26} height={14} rx={7} style={{ fill: paint.foot }} />
        <rect data-p-part="footR" x={158} y={384} width={26} height={14} rx={7} style={{ fill: paint.foot }} />
        <path d={BODY_PATH} style={{ fill: paint.body }} />
        {shaded ? (
          <>
            <g clipPath={`url(#${ID}-clipbody)`}>
              <rect x={110} y={248} width={100} height={60} style={{ fill: `url(#${ID}-under)` }} />
              <ellipse cx={150} cy={84} rx={40} ry={14} transform="rotate(-18 150 84)" style={{ fill: P_SHADING.sheen }} />
            </g>
            <path d={BODY_PATH} strokeWidth={3} style={{ fill: "none", stroke: `url(#${ID}-rim)` }} />
          </>
        ) : null}

        <rect x={152} y={98} width={122} height={116} rx={52} style={{ fill: paint.face }} />
        <rect x={152} y={98} width={122} height={116} rx={52} strokeWidth={2} style={{ fill: "none", stroke: paint.faceEdge }} />

        <g strokeWidth={5} strokeLinecap="round" style={{ stroke: paint.stroke }}>
          <line data-p-part="browL" x1={171} y1={122} x2={201} y2={122} />
          <line data-p-part="browR" x1={226} y1={122} x2={256} y2={122} />
        </g>

        <Eye side="L" cx={187} paint={paint} />
        <Eye side="R" cx={240} paint={paint} />

        <g>
          {/* The closed smile is one curve, scaled in depth by the pose; a shallow smile is the flat line. */}
          <path data-p-part="smile" d="M196 190Q213 204 230 190" strokeWidth={5} strokeLinecap="round" style={{ fill: "none", stroke: paint.stroke }} />
          <path data-p-part="flat" d="M198 192L228 192" strokeWidth={5} strokeLinecap="round" opacity={0} style={{ fill: "none", stroke: paint.stroke }} />
          <g data-p-part="mouthOpen" opacity={0}>
            <ellipse cx={213} cy={194} rx={13} ry={8} style={{ fill: paint.stroke }} />
            <ellipse cx={213} cy={198} rx={7} ry={3.6} style={{ fill: paint.tongue }} />
          </g>
        </g>
      </g>
    </svg>
  );
});

/** The rig's moving parts, found by their data-p-part hooks. */
export interface PRig {
  body: SVGGElement;
  ground: SVGEllipseElement;
  armL: SVGGElement;
  armR: SVGGElement;
  footL: SVGRectElement;
  footR: SVGRectElement;
  pupils: SVGGElement[];
  lids: SVGRectElement[];
  browL: SVGLineElement;
  browR: SVGLineElement;
  smile: SVGPathElement;
  flat: SVGPathElement;
  mouthOpen: SVGGElement;
}

export function readRig(svg: Element): PRig | null {
  const one = <T extends Element>(part: string) => svg.querySelector<T>(`[data-p-part="${part}"]`);
  const all = <T extends Element>(part: string) => Array.from(svg.querySelectorAll<T>(`[data-p-part="${part}"]`));
  const rig = {
    body: one<SVGGElement>("body"),
    ground: one<SVGEllipseElement>("ground"),
    armL: one<SVGGElement>("armL"),
    armR: one<SVGGElement>("armR"),
    footL: one<SVGRectElement>("footL"),
    footR: one<SVGRectElement>("footR"),
    pupils: all<SVGGElement>("pupil"),
    lids: all<SVGRectElement>("lid"),
    browL: one<SVGLineElement>("browL"),
    browR: one<SVGLineElement>("browR"),
    smile: one<SVGPathElement>("smile"),
    flat: one<SVGPathElement>("flat"),
    mouthOpen: one<SVGGElement>("mouthOpen"),
  };
  if (Object.values(rig).some((part) => part === null) || rig.pupils.length !== 2 || rig.lids.length !== 2) return null;
  return rig as PRig;
}
