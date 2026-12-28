import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Prism } from "./roadmap";
import { hexCorners } from "./roadmap-geometry";
import { BOARD_POSES, BULB, BULB_LOOK, BULB_SIDES, CAP, CELL, CELLS, FILAMENT_HALF, FILAMENT_PATH, HALL, TASSEL, VIEW, holdsFilament, inkOf, pointsOf, slab, type Point } from "./sector-geometry";

/**
 * The four sector cards' drawings, built by hand from the shapes in sector-geometry.ts: thin ink lines, lime
 * edges; the Accelerators' lightbulb is a solid model instead (CSS 3D, the roadmap's prisms; its look is
 * BULB_LOOK). The markup is the finished drawing; with motion each is put together as its card
 * scrolls in (src/site/motion/sector-motion.tsx), by the parts named here with `data-part`.
 *
 * Approved exception: a very soft lime glow behind each drawing (pending Ebin). It is still, and lives in
 * index.css (.sector-glow).
 * Approved exception: slow idle drift of the bulb layers (pending Ebin). CSS animations in index.css, only once
 * the bulb is whole and while it is in view (data-bulb-idle, sector-motion.tsx).
 */
export type Sector = "incubators" | "accelerators" | "universities" | "government";

const Face = ({ points, tone, ...rest }: { points: readonly Point[]; tone: "top" | "left" | "front" | "right" | "lime" } & Omit<React.SVGProps<SVGPolygonElement>, "points">) => <polygon points={pointsOf(points)} className={`sector-${tone}`} {...rest} />;
const Rim = ({ points, ...rest }: { points: readonly Point[] } & Omit<React.SVGProps<SVGPolylineElement>, "points">) => <polyline points={pointsOf(points)} className="sector-edge" {...rest} />;
const below = (points: readonly Point[], by: number): Point[] => points.map(([x, y]) => [x, y + by]);

function Slab({ x, y, r, h, squash }: { x: number; y: number; r: number; h: number; squash: number }) {
  const { top, sides, rim } = slab(x, y, r, h, squash);
  return (
    <>
      <Face points={sides[0]!} tone="left" />
      <Face points={sides[1]!} tone="front" />
      <Face points={sides[2]!} tone="right" />
      <Rim points={below(rim, 2.6)} />
      <Face points={top} tone="top" />
    </>
  );
}

function Incubators() {
  return CELLS.map((c) => (
    <g key={c.order} data-part="cell" data-order={c.order}>
      <Slab x={c.x} y={c.y} r={CELL.r} h={CELL.h} squash={CELL.squash} />
      {c.order === 0 ? <Face points={slab(c.x, c.y, CELL.r, CELL.h, CELL.squash).top} tone="lime" data-part="fill" /> : null}
    </g>
  ));
}

/** BULB_LOOK for the styles: `rimWidth` is --bulb-rim-width; and the ink of each side, --bulb-ink-0. */
const LOOK = Object.fromEntries([
  ...Object.entries(BULB_LOOK).map(([name, value]) => [`--bulb-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value]),
  ...BULB_SIDES.map((k) => [`--bulb-ink-${k}`, inkOf(k)]),
]) as CSSProperties;

/** The lightbulb. Nothing round the model may clip, filter or fade it, or Safari draws it flat: its shadow is a
 *  sibling behind it, and only single faces ever fade. */
function Lightbulb() {
  return (
    <div className="bulb" style={LOOK}>
      <span className="bulb-shadow" data-part="shadow" />
      <div className="bulb-camera">
        <div className="bulb-object" data-part="object">
          {BULB.map((s, i) => (
            <div key={i} className={cn("bulb-place", `bulb-${s.part}`, (BULB[i + 1]?.r ?? 0) > s.r && "bulb-under")} style={{ ["--z" as string]: s.z, ["--r" as string]: s.r, ["--h" as string]: s.h, ["--i" as string]: i } as CSSProperties}>
              <div className="bulb-slab" data-part="slab">
                <Prism r={s.r} h={s.h} sides={BULB_SIDES} />
                {holdsFilament(s) && (
                  <svg className="rp-face bulb-wire" viewBox={`${-FILAMENT_HALF} ${-(s.z + s.h)} ${2 * FILAMENT_HALF} ${s.h}`}>
                    <path d={FILAMENT_PATH} className="bulb-coil" />
                    <g data-part="light">
                      <path d={FILAMENT_PATH} className="bulb-halo" />
                      <path d={FILAMENT_PATH} />
                    </g>
                  </svg>
                )}
                {(s.part === "dome" || s.part === "cap") && (
                  <svg className="rp-top bulb-rim" viewBox="-1 -1 2 2" data-part="light">
                    <polygon points={hexCorners(1 - BULB_LOOK.inset / s.r).map((p) => `${p.x},${p.y}`).join(" ")} />
                  </svg>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Universities() {
  const board = BOARD_POSES.at(-1)!;
  const [fx, fy] = TASSEL.from;
  const [ex, ey] = TASSEL.edge;
  const end = ey + TASSEL.drop;
  const { band } = CAP;
  return (
    <>
      <g data-part="band">
        <Slab x={240} y={band.y} r={band.r} h={band.h} squash={CAP.squash} />
      </g>
      <g data-part="board">
        <Face points={board.left} tone="left" data-face="left" />
        <Face points={board.right} tone="right" data-face="right" />
        <Rim points={board.rim} data-face="rim" />
        <Face points={board.top} tone="top" data-face="top" />
      </g>
      <g data-part="cord">
        <path d={`M${fx} ${fy} L${ex} ${ey}`} className="sector-line" />
        <Slab x={fx} y={fy - 5} r={10} h={5} squash={CAP.squash} />
      </g>
      <g data-part="tassel">
        <path d={`M${ex} ${ey} V${end - 34}`} className="sector-line" />
        <polygon points={pointsOf([[ex - 6, end - 28], [ex + 6, end - 28], [ex + 12, end + 14], [ex - 12, end + 14]])} className="sector-lime" />
        <path d={`M${ex - 3} ${end - 26} L${ex - 5} ${end + 13} M${ex + 3} ${end - 26} L${ex + 5} ${end + 13}`} className="sector-line sector-fine" />
        <rect x={ex - 7.5} y={end - 36} width={15} height={9} rx={2} className="sector-top" />
      </g>
    </>
  );
}

function Government() {
  const { steps, floor, columns, beam, eaves, half, peak } = HALL;
  return (
    <>
      <defs>
        <clipPath id="sector-hall-floor">
          <rect x={0} y={0} width={VIEW.width} height={floor} />
        </clipPath>
      </defs>
      {steps.map((s, i) => (
        <g key={i} data-part="step">
          <rect x={s.x} y={s.y - s.lip} width={s.width} height={s.lip} className="sector-top" />
          <rect x={s.x} y={s.y} width={s.width} height={s.h} className="sector-left" />
          <path d={`M${s.x} ${s.y + 2.6} H${s.x + s.width}`} className="sector-edge" />
          <path d={`M${s.x} ${s.y} H${s.x + s.width}`} className="sector-line" />
        </g>
      ))}
      {/* Each column rises from behind the floor's edge. */}
      <g clipPath="url(#sector-hall-floor)">
        {columns.map((c) => (
          <g key={c.x} data-part="column">
            <rect x={c.x - 13} y={c.top} width={26} height={c.h} className="sector-top" />
            <rect x={c.x + 5} y={c.top} width={8} height={c.h} className="sector-right" />
            <path d={`M${c.x - 5} ${c.top + 12} V${c.top + c.h - 10} M${c.x} ${c.top + 12} V${c.top + c.h - 10}`} className="sector-line sector-fine" />
            <rect x={c.x - 18} y={c.top} width={36} height={9} className="sector-left" />
            <rect x={c.x - 18} y={c.top + c.h - 8} width={36} height={9} className="sector-left" />
          </g>
        ))}
      </g>
      <g data-part="pediment">
        <rect x={beam.x} y={beam.y} width={beam.width} height={beam.h} className="sector-top" />
        <path d={`M${beam.x} ${beam.y + 13} H${beam.x + beam.width}`} className="sector-line sector-fine" />
        <rect x={240 - half} y={eaves} width={half * 2} height={9} className="sector-left" />
        <polygon points={pointsOf([[240 - half, eaves], [240, peak], [240 + half, eaves]])} className="sector-top" />
        <polygon points={pointsOf([[240 - half + 36, eaves - 7], [240, peak + 14], [240 + half - 36, eaves - 7]])} className="sector-left" />
        <path d={`M${240 - half} ${eaves} L240 ${peak} L${240 + half} ${eaves}`} pathLength={1} className="sector-edge" data-part="line" />
      </g>
    </>
  );
}

const DRAWINGS: Record<Exclude<Sector, "accelerators">, () => ReactNode> = { incubators: Incubators, universities: Universities, government: Government };

export function SectorDrawing({ sector }: { sector: Sector }) {
  return (
    <div aria-hidden="true" className="sector-art" data-sector={sector}>
      <span className="sector-glow" />
      {sector === "accelerators" ? (
        <Lightbulb />
      ) : (
        <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} className="sector-svg">
          {DRAWINGS[sector]()}
        </svg>
      )}
    </div>
  );
}
