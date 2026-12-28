import { useEffect, useRef } from "react";
import type { Sector } from "@/site/components/sector-drawings";
import { BOARD_POSES, BULB_LOOK, BULB_SCROLL, CELL, CELLS, HALL, TASSEL, VIEW, pointsOf } from "@/site/components/sector-geometry";
import type { GsapModules } from "./gsap-loader";
import { loadGsap } from "./gsap-loader";
import { usePinned } from "./grid-motion";
import { screenHeight } from "./stage";

/**
 * Scroll motion for the sector cards (src/site/components/sector-cards.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): the cards themselves are held
 *   by CSS (position: sticky). Here each card's drawing is put together by one timeline scrubbed to that card's
 *   own way up the window: from its top at START of the window's height until it is held, when it is finished.
 *   The lightbulb takes longer, most of it while its card is held (BULB_SCROLL); then its slabs drift, a CSS
 *   animation that is only started and paused here (IDLE_ATTR).
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; the drawings
 *   are finished.
 *
 * Only transforms and opacity move, with two exceptions inside the drawings: the points of the cap's board
 * (which tilts) and the drawing-in of the pediment's line. Everything is reverted on unmount.
 */

/** Where a card's top is in the window when its drawing begins. */
export const START = 0.84;
/** On the lightbulb, from the first time it is whole: "run" while it is whole and in view, "pause" once the next
 *  card has covered it or the tab is hidden, "wait" while it is being taken apart again (index.css). */
export const IDLE_ATTR = "data-bulb-idle";
export const idleFor = (at: { isActive: boolean; progress: number }, hidden: boolean): "run" | "pause" | "wait" =>
  at.isActive ? (hidden ? "pause" : "run") : at.progress > 0 ? "pause" : "wait";

type Timeline = ReturnType<GsapModules["gsap"]["timeline"]>;
type Parts = (name: string) => SVGElement[];

/** A length in the lightbulb's units as px, read again on every refresh (.bulb-camera in index.css). */
const bulbPx = (units: number) => (_: number, slab: Element) => {
  const box = slab.closest(".bulb")!;
  return units * BULB_LOOK.scale * Math.min(box.clientWidth / VIEW.width, box.clientHeight / VIEW.height);
};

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
  // The slabs come down one on another, each settling flat as the next few follow: the screw, the neck, the dome,
  // the cap; when the last lies still the filament lights. The whole object turns a little all the while.
  accelerators(t, parts) {
    const slabs = parts("slab");
    t.fromTo(parts("object"), { rotation: BULB_LOOK.turnFrom }, { rotation: BULB_LOOK.turn, duration: 1 }, 0);
    t.fromTo(parts("shadow"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.04);
    slabs.forEach((slab, i) => {
      const at = (i * 0.67) / (slabs.length - 1);
      const way = i % 2 ? -1 : 1;
      // Its single faces fade in, never the slab: Safari draws a faded 3D group flat.
      t.fromTo(slab.querySelectorAll(".rp-face"), { opacity: 0 }, { opacity: 1, duration: 0.045 }, at);
      t.fromTo(slab, { z: bulbPx(BULB_LOOK.drop) }, { z: 0, duration: 0.16, ease: "power2.out" }, at);
      t.fromTo(slab, { rotation: way * BULB_LOOK.twist, rotationX: way * BULB_LOOK.tip }, { rotation: 0, rotationX: 0, duration: 0.16, ease: "power2.out" }, at);
    });
    t.fromTo(parts("light"), { opacity: 0 }, { opacity: 1, duration: 0.15, ease: "sine.inOut" }, 0.85);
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
  const { mode, layout, held, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = root.current;
        if (cancelled || !el) return;
        let onHidden: (() => void) | null = null;
        const media = gsap.context(() => {
          el.querySelectorAll<HTMLElement>("[data-sector-card]").forEach((card) => {
            const art = card.querySelector<HTMLElement>("[data-sector]")!;
            const held = () => parseFloat(getComputedStyle(card).top) || 0;
            const bulb = art.querySelector(".bulb");
            const timeline = gsap.timeline({
              defaults: { ease: "none" },
              scrollTrigger: {
                trigger: card.parentElement!.querySelector("[data-sector-mark]"),
                start: () => `top ${Math.round(screenHeight() * (bulb ? BULB_SCROLL.start : START))}px`,
                end: () => (bulb ? `+=${Math.round(screenHeight() * BULB_SCROLL.build)}` : `top ${held()}px`),
                scrub: true,
                invalidateOnRefresh: true,
              },
            });
            BUILD[art.dataset.sector as Sector](timeline, (name) => Array.from(art.querySelectorAll<SVGElement>(`[data-part="${name}"]`)));
            timeline.set({}, {}, 1);
            const next = card.parentElement!.nextElementSibling?.querySelector("[data-sector-mark]");
            if (!bulb || !next) return;
            // Its idle drift runs from the moment it is whole until the next card is held over it.
            const tell = (at: { isActive: boolean; progress: number }) => {
              const idle = idleFor(at, document.hidden);
              if (idle !== "wait" || bulb.hasAttribute(IDLE_ATTR)) bulb.setAttribute(IDLE_ATTR, idle);
            };
            const whole = ScrollTrigger.create({ trigger: next, start: () => timeline.scrollTrigger!.end, end: () => `top ${held()}px`, invalidateOnRefresh: true, onToggle: tell, onLeaveBack: tell, onRefresh: tell });
            onHidden = () => tell(whole);
            document.addEventListener("visibilitychange", onHidden);
            // The model is many layers: it is not drawn while the next card, held over it, covers it whole.
            gsap.to(bulb, { visibility: "hidden", duration: 0, immediateRender: false, scrollTrigger: { trigger: next, start: () => `top ${held()}px`, toggleActions: "play none none reverse", invalidateOnRefresh: true } });
          });
        });
        ScrollTrigger.refresh();
        undo = () => {
          if (onHidden) document.removeEventListener("visibilitychange", onHidden);
          media.revert();
          el.querySelector(".bulb")?.removeAttribute(IDLE_ATTR);
        };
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
  }, [enabled, layout, held]);

  return { root, mode };
}
