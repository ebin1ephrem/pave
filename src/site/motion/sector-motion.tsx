import { useEffect, useRef } from "react";
import type { Sector } from "@/site/components/sector-drawings";
import { BOARD_POSES, CELL, CELLS, HALL, TASSEL, pointsOf } from "@/site/components/sector-geometry";
import type { GsapModules } from "./gsap-loader";
import { loadGsap } from "./gsap-loader";
import { usePinned } from "./grid-motion";

/**
 * Scroll motion for the sector cards (src/site/components/sector-cards.tsx).
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the roadmap's thresholds): the cards themselves are held
 *   by CSS (position: sticky). Here each card's drawing is put together by one timeline scrubbed to that card's
 *   own way up the window: from its top at START of the window's height until it is held, when it is finished.
 * - "still" (reduced motion, touch, small screens, or GSAP failed to load): nothing here runs; the drawings
 *   are finished.
 *
 * Only transforms and opacity move, with two exceptions inside the drawings: the points of the cap's board
 * (which tilts) and the drawing-in of the pediment's line. Everything is reverted on unmount.
 */

/** Where a card's top is in the window when its drawing begins. */
export const START = 0.84;

type Timeline = ReturnType<GsapModules["gsap"]["timeline"]>;
type Parts = (name: string) => SVGElement[];

/** Each drawing's timeline, from 0 to 1. */
export const BUILD: Record<Sector, (t: Timeline, parts: Parts) => void> = {
  // Six cells slide in from six sides, stop short, and click home; then the centre one fills.
  incubators(t, parts) {
    const cells = parts("cell");
    CELLS.forEach(({ from: [dx, dy], order }, i) => {
      const cell = cells[i]!;
      if (order === 0) return void t.fromTo(cell, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.2, ease: "power2.out" }, 0);
      const at = 0.14 + (order - 1) * 0.07;
      const away = (by: number) => ({ x: dx * by, y: dy * by });
      t.fromTo(cell, { opacity: 0 }, { opacity: 1, duration: 0.12 }, at);
      t.fromTo(cell, away(CELL.slide + CELL.near), { ...away(CELL.near), duration: 0.24, ease: "power2.out" }, at);
      t.to(cell, { x: 0, y: 0, duration: 0.07, ease: "power2.in" }, 0.72);
    });
    t.fromTo(parts("fill"), { opacity: 0 }, { opacity: 1, duration: 0.14 }, 0.84);
  },
  // The slabs come down one on another: the screw, the neck, the dome; then the filament lights.
  accelerators(t, parts) {
    const slabs = parts("slab");
    slabs.forEach((slab, i) => {
      const at = (i * 0.62) / (slabs.length - 1);
      t.fromTo(slab, { opacity: 0 }, { opacity: 1, duration: 0.07 }, at);
      t.fromTo(slab, { y: -64 }, { y: 0, duration: 0.14, ease: "power2.in" }, at);
    });
    t.fromTo(parts("filament"), { opacity: 0 }, { opacity: 1, duration: 0.08 }, 0.78);
    t.fromTo(parts("light"), { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.88);
  },
  // The band, then the board tilts down onto it, then the tassel swings once and hangs.
  universities(t, parts) {
    t.fromTo(parts("band"), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.18, ease: "power2.out" }, 0);
    const [board] = parts("board");
    const start = 0.14;
    const each = 0.46 / (BOARD_POSES.length - 1);
    t.fromTo(board!, { opacity: 0 }, { opacity: 1, duration: 0.1 }, start);
    (["top", "left", "right", "rim"] as const).forEach((face) => {
      const el = board!.querySelector(`[data-face="${face}"]`);
      BOARD_POSES.slice(1).forEach((pose, i) => t.fromTo(el, { attr: { points: pointsOf(BOARD_POSES[i]![face]) } }, { attr: { points: pointsOf(pose[face]) }, duration: each, immediateRender: i === 0 }, start + i * each));
    });
    t.fromTo(parts("cord"), { opacity: 0 }, { opacity: 1, duration: 0.07 }, 0.62);
    const tassel = parts("tassel");
    const svgOrigin = TASSEL.edge.join(" ");
    t.fromTo(tassel, { opacity: 0 }, { opacity: 1, duration: 0.06 }, 0.66);
    t.fromTo(tassel, { rotation: -74, svgOrigin }, { rotation: 15, svgOrigin, duration: 0.17, ease: "sine.inOut" }, 0.66);
    t.to(tassel, { rotation: 0, svgOrigin, duration: 0.15, ease: "sine.inOut" }, 0.83);
  },
  // Steps slide in from either side, columns rise one after another, the pediment lands, its line is drawn.
  government(t, parts) {
    parts("step").forEach((step, i) => {
      t.fromTo(step, { opacity: 0 }, { opacity: 1, duration: 0.08 }, i * 0.07);
      t.fromTo(step, { x: i % 2 ? 110 : -110 }, { x: 0, duration: 0.18, ease: "power2.out" }, i * 0.07);
    });
    parts("column").forEach((column, i) => t.fromTo(column, { y: HALL.columns[i]!.h + 6 }, { y: 0, duration: 0.17, ease: "power2.out" }, 0.28 + i * 0.07));
    t.fromTo(parts("pediment"), { opacity: 0 }, { opacity: 1, duration: 0.07 }, 0.66);
    t.fromTo(parts("pediment"), { y: -58 }, { y: 0, duration: 0.16, ease: "power2.in" }, 0.66);
    t.fromTo(parts("line"), { strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.17 }, 0.83);
  },
};

export function useSectorMotion() {
  const root = useRef<HTMLDivElement>(null);
  const { mode, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = root.current;
        if (cancelled || !el) return;
        const media = gsap.context(() => {
          el.querySelectorAll<HTMLElement>("[data-sector-card]").forEach((card) => {
            const art = card.querySelector<HTMLElement>("[data-sector]")!;
            const held = () => parseFloat(getComputedStyle(card).top) || 0;
            const timeline = gsap.timeline({
              defaults: { ease: "none" },
              scrollTrigger: {
                trigger: card.parentElement!.querySelector("[data-sector-mark]"),
                start: () => `top ${Math.round(window.innerHeight * START)}px`,
                end: () => `top ${held()}px`,
                scrub: true,
                invalidateOnRefresh: true,
              },
            });
            BUILD[art.dataset.sector as Sector](timeline, (name) => Array.from(art.querySelectorAll<SVGElement>(`[data-part="${name}"]`)));
            timeline.set({}, {}, 1);
          });
        });
        ScrollTrigger.refresh();
        undo = () => media.revert();
      })
      .catch(() => {
        if (!cancelled) fail();
      });
    return () => {
      cancelled = true;
      undo?.();
    };
    // `fail` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { root, mode };
}
