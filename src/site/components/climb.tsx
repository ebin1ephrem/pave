import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CLIMB_RESERVE_ATTR, useClimbMotion, type ClimbMode } from "@/site/motion/climb-motion";
import { BAND_STEPS, STEPS, bandOf, type BandIndex } from "./climb-geometry";

/**
 * "The climb" on the home page: nine numbered columns built as a CSS 3D staircase, beside a list of
 * the three groups they fall into. Numbers and the three group names only: no stage content.
 *
 * The finished staircase (at the isometric default view) and the list are the markup and CSS
 * themselves, so with motion off (reduced motion, before or without GSAP) both simply show.
 * src/site/motion/climb-motion.tsx adds the scroll story. Sizes and placement live in src/index.css
 * ("The climb"), in units of the scene's width, so the object scales with its column.
 */

export const CLIMB_HEADING = "Nine stages. Six dimensions.";
export const CLIMB_SENTENCE = "Every startup in every program is assessed the same way, across six dimensions and nine stages.";

/** The three groups' names and lines. Awaiting final approval: change the copy here and nowhere else. */
export const CLIMB_BANDS = [
  { name: "Explore", line: "Is the problem real, and who has it?" },
  { name: "Validate", line: "Does it work, and can it be shown?" },
  { name: "Scale", line: "Can it grow in a repeatable way?" },
] as const;

/** Light and shade on the staircase (gradients, the floor and ball shadows). Off: flat tokens only. */
export const CLIMB_SHADED = true;

/** The one column in the accent colour. */
export const ACCENT_STEP = 4;

/** The faces of a column: a top and four sides (no bottom: it stands on the floor). */
export const SIDES = ["front", "back", "left", "right"] as const;
export const FACES = ["top", ...SIDES] as const;
export type Face = (typeof FACES)[number];

/** Flat fills, as theme tokens (with shading off, and under the shading's gradients). */
export const CLIMB_FACES = {
  top: "canvas",
  left: "subtle",
  front: "line",
  right: "line-strong",
  back: "line-strong",
  accent: "accent",
  number: "ink",
  edge: "line-strong",
  ball: "ink",
} as const;
/** List rows: the active group in ink, the others in muted (src/index.css, "The climb"). */
export const CLIMB_ROW_TOKENS = { active: "ink", inactive: "muted" } as const;

/** The range of a group, as on the list: "1 to 3". */
export const bandRange = (band: BandIndex) => `${BAND_STEPS[band][0]} to ${BAND_STEPS[band][2]}`;

/**
 * The staircase. `ball` adds the ball and its contact shadow, for the scroll story only.
 *
 * scene (perspective) > tilt (rotateX) > object (rotateY) > floor, columns, labels, ball.
 * Each column: a placed box (data-climb-col) > the group GSAP moves (data-climb-step) > five faces
 * (.climb-face, which the scatter fades) > a skin that only ever dims (data-climb-face), holding the
 * fill, the accent on column 4, and the number on the four sides. Opacity is never set on an element
 * with 3D children, which would flatten it.
 * Each group's label (a decorative copy of its list row) stands above its middle column: a stem
 * turned back about the vertical, and a card turned back fully like the ball, so both face the viewer.
 */
export function ClimbStaircase({ ball = false, pinned = false }: { ball?: boolean; pinned?: boolean }) {
  return (
    // Pinned: as wide as the column, at most 86vh high (91.06vh wide at 720 / 680) and 900px wide.
    <div aria-hidden="true" className={cn("climb-scene w-full", pinned ? "max-w-[min(900px,91.06vh)]" : "max-w-[720px]")}>
      <div className="climb-tilt" data-climb-tilt="">
        <div className="climb-object" data-climb-object="">
          <div className="climb-floor" />
          {STEPS.map((step) => (
            <div key={step} className="climb-col" data-climb-col={step}>
              <div className="climb-move" data-climb-step={step} data-climb-band={bandOf(step) + 1}>
                {FACES.map((face) => (
                  <div key={face} className={`climb-face climb-face--${face}`} data-climb-side={face}>
                    <div className="climb-skin" data-climb-face="">
                      {step === ACCENT_STEP && <div className="climb-accent" data-climb-accent="" />}
                      {face !== "top" && <span className="climb-number">{step}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {([0, 1, 2] as const).map((band) => (
            <div key={band} aria-hidden="true" className="climb-label" data-climb-label={band + 1}>
              <div className="climb-label-stem" data-climb-label-stem="">
                <span className="climb-label-line" />
              </div>
              <div className="climb-label-card" data-climb-label-card="">
                <div className="climb-label-plate">
                  <span className="climb-label-range">{bandRange(band)}</span>
                  <span className="climb-label-name">{CLIMB_BANDS[band].name}</span>
                </div>
              </div>
            </div>
          ))}
          {ball && <div className="climb-contact" data-climb-contact="" />}
          {ball && <div className="climb-ball" data-climb-ball="" />}
        </div>
      </div>
    </div>
  );
}

function RowText({ band }: { band: BandIndex }) {
  return (
    <>
      <span className="block text-[12.5px] tracking-[0.04em] tabular-nums">{bandRange(band)}</span>
      <span className="mt-0.5 block font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">{CLIMB_BANDS[band].name}</span>
      <span className="mt-1 block text-[14.5px] leading-relaxed">{CLIMB_BANDS[band].line}</span>
    </>
  );
}

/** The list of the three groups. On small screens and touch, a row can be picked to pick out its columns. */
function ClimbRows({ mode, picked, onPick }: { mode: ClimbMode; picked: BandIndex | null; onPick: (band: BandIndex | null) => void }) {
  const row = (band: BandIndex, children: ReactNode) => (
    <li key={band} data-climb-row={band + 1} className="climb-row border-t border-line first:border-t-0">
      {children}
    </li>
  );
  return (
    <ol data-climb-rows="" className={cn("max-w-[440px]", mode === "pin" ? "mt-6" : "mt-8")}>
      {([0, 1, 2] as const).map((band) =>
        mode === "rise"
          ? row(
              band,
              <button
                type="button"
                aria-pressed={picked === band}
                onClick={() => onPick(band)}
                onFocus={() => onPick(band)}
                onBlur={(e) => {
                  if (!e.currentTarget.closest("ol")?.contains(e.relatedTarget as Node | null)) onPick(null);
                }}
                className="block w-full cursor-pointer py-4 pl-4 text-left"
              >
                <RowText band={band} />
              </button>,
            )
          : row(
              band,
              // Pinned, the rows are tighter so the stage fits a 700px-high screen.
              <div className={cn("pl-4", mode === "pin" ? "py-2" : "py-4")}>
                <RowText band={band} />
              </div>,
            ),
      )}
    </ol>
  );
}

export function Climb({ shaded = CLIMB_SHADED }: { shaded?: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const reserve = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const { mode } = useClimbMotion(stage, reserve);
  const [picked, setPicked] = useState<BandIndex | null>(null);
  const active = mode === "rise" ? picked : null;

  // A tap or click anywhere outside the list clears the picked row. No position is read.
  useEffect(() => {
    if (active === null) return;
    const clear = (e: Event) => {
      if (!rows.current?.contains(e.target as Node)) setPicked(null);
    };
    document.addEventListener("click", clear);
    return () => document.removeEventListener("click", clear);
  }, [active]);

  return (
    <section
      aria-labelledby="climb-heading"
      data-climb-mode={mode}
      data-climb-focus={active === null ? undefined : active + 1}
      data-climb-shaded={shaded ? "" : undefined}
      className="border-t border-line"
    >
      <div
        ref={stage}
        className={cn(
          "page-shell grid items-center gap-10 lg:gap-16",
          // Pinned: a narrow text column and the scene takes the rest; less padding so the stage fits a
          // 700px-high screen (see climb-motion.tsx).
          mode === "pin" ? "lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] py-8" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] py-16 md:py-24",
        )}
      >
        <div ref={rows} className="max-w-[520px]">
          <h2 id="climb-heading" className="climb-heading display-md">
            {CLIMB_HEADING}
          </h2>
          <p className="lede mt-5">{CLIMB_SENTENCE}</p>
          <ClimbRows mode={mode} picked={active} onPick={setPicked} />
        </div>
        {/* Pinned: centred in its column, then moved right (climb-shift in index.css) so the staircase
            sits centred between the text column and the window's edge. */}
        <div className={cn("flex justify-center", mode === "pin" ? "climb-shift" : "lg:justify-end")}>
          <ClimbStaircase ball={mode === "pin"} pinned={mode === "pin"} />
        </div>
      </div>
      {/* The extra scroll the pin plays over (four screens), in place before GSAP loads so nothing
          below moves. Last child, so React never has to insert next to the pinned stage. */}
      {mode === "pin" && <div ref={reserve} {...{ [CLIMB_RESERVE_ATTR]: "" }} aria-hidden="true" className="h-[400vh]" />}
    </section>
  );
}
