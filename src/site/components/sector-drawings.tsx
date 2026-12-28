import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Prism } from "./roadmap";
import { hexCorners } from "./roadmap-geometry";
import { BOARD, BULB, CELLS, CROWN, FILAMENT_HALF, FILAMENT_PATH, HALL, HANG, TASSEL, TRIM, holdsFilament, inkOf, lookOf, sidesOf, type Look, type Piece, type Sector } from "./sector-geometry";

/**
 * The four sector cards' objects, solid models built from the roadmap's hexagonal prisms (CSS 3D) by the numbers
 * in sector-geometry.ts, all with one look (SECTOR_LOOK): a honeycomb, a lightbulb, a graduation cap and a columned
 * hall. The markup is the finished object; with motion each is put together as its card scrolls in
 * (src/site/motion/sector-motion.tsx), by the parts named here with `data-part`.
 *
 * Nothing round a model may clip, filter or fade it, or Safari draws it flat: its shadow and the light behind it are
 * siblings, and only single faces ever fade.
 *
 * Approved exception: a very soft lime glow behind each drawing (pending Ebin). It is still, and lives in
 * index.css (.sector-glow).
 * Approved exception: slow idle drift of the sector objects (pending Ebin). CSS animations in index.css, only once
 * an object is whole and while it is in view (data-model-idle, sector-motion.tsx).
 */
export type { Sector } from "./sector-geometry";

type Vars = Record<`--${string}`, string | number>;
const css = (vars: Vars) => vars as CSSProperties;
const SIDES = [0, 1, 2, 3, 4, 5];
const inks = (look: Look, piece?: Piece): Vars => Object.fromEntries(SIDES.map((k) => [`--model-ink-${k}`, inkOf(look, k, piece)]));
/** The look for the styles: `rimWidth` is --model-rim-width; and the ink of each side, --model-ink-0. */
const varsOf = (look: Look): Vars => ({ ...Object.fromEntries(Object.entries(look).map(([name, value]) => [`--model-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value])), ...inks(look) });

const hexagon = (r: number) => hexCorners(r).map((p) => `${p.x},${p.y}`).join(" ");

/** One piece in its place: the place drifts (index.css), the slab in it is what the scroll moves. */
function PieceOf({ piece, look, children }: { piece: Piece; look: Look; children?: ReactNode }) {
  const { x = 0, y = 0, z, r, h, spin, stretch, beat, ring, under, grow, rim, lime } = piece;
  const shaped = spin !== undefined || stretch !== undefined;
  const sides = sidesOf(look, piece);
  const body = (
    <>
      <Prism r={r} h={h} sides={sides} />
      {children}
      {rim && (
        <svg className="rp-top model-rim" viewBox="-1 -1 2 2" data-part="light">
          <polygon points={hexagon(1 - look.inset / r)} />
        </svg>
      )}
      {lime && (
        <div className="model-lime" data-part="lime" style={css({ "--lift": lime.z })}>
          <Prism r={lime.r} h={lime.h} sides={sides} />
        </div>
      )}
    </>
  );
  return (
    <div className={cn("model-place", ring && "model-ring", under && "model-under")} style={css({ "--x": x, "--y": y, "--z": z, "--r": r, "--h": h, "--i": beat, ...(shaped ? inks(look, piece) : {}) })}>
      <div className={cn("model-slab", grow && "model-grow")} data-part="slab">
        {shaped ? (
          <div className="model-shape" style={css({ "--spin": spin ?? 0, "--along": stretch?.[0] ?? 1, "--across": stretch?.[1] ?? 1 })}>
            {body}
          </div>
        ) : (
          body
        )}
      </div>
    </div>
  );
}

const pieces = (list: readonly Piece[], look: Look) => list.map((piece, i) => <PieceOf key={i} piece={piece} look={look} />);

const MODELS: Record<Sector, (look: Look) => ReactNode> = {
  incubators: (look) => pieces(CELLS, look),
  accelerators: (look) =>
    BULB.map((s, i) => (
      <PieceOf key={i} piece={s} look={look}>
        {holdsFilament(s) && (
          <svg className="rp-face model-wire" viewBox={`${-FILAMENT_HALF} ${-(s.z + s.h)} ${2 * FILAMENT_HALF} ${s.h}`}>
            <path d={FILAMENT_PATH} className="model-coil" />
            <g data-part="light">
              <path d={FILAMENT_PATH} className="model-halo" />
              <path d={FILAMENT_PATH} />
            </g>
          </svg>
        )}
      </PieceOf>
    )),
  universities: (look) => (
    <>
      {pieces([...CROWN, BOARD, ...TRIM], look)}
      <div className="model-hang" style={css({ "--x": HANG.x, "--y": HANG.y, "--z": HANG.z })}>
        <div className="model-swing" data-part="tassel">
          {pieces(TASSEL, look)}
        </div>
      </div>
    </>
  ),
  government: (look) => pieces([...HALL.steps, ...HALL.columns, ...HALL.roof], look),
};

export function SectorDrawing({ sector }: { sector: Sector }) {
  const look = lookOf(sector);
  return (
    <div aria-hidden="true" className="sector-art" data-sector={sector}>
      <span className="sector-glow" />
      <div className="model" style={css(varsOf(look))}>
        <span className="model-shadow" data-part="shadow" />
        <div className="model-camera">
          <div className="model-object" data-part="object">
            {MODELS[sector](look)}
          </div>
        </div>
      </div>
    </div>
  );
}
