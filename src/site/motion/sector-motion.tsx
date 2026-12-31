import { useEffect, useRef } from "react";
import { CELLS, HALL, SECTOR_SCROLL, VIEW, lookOf, type Look, type Sector } from "@/site/components/sector-geometry";
import type { GsapModules } from "./gsap-loader";
import { loadGsap } from "./gsap-loader";
import { usePinned } from "./grid-motion";
import { screenHeight } from "./stage";

/**
 * Scroll motion for the sector cards (src/site/components/sector-cards.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): the cards themselves are held
 *   by CSS (position: sticky). Here each card's object is put together from the ground up by one timeline scrubbed
 *   to the page (SECTOR_SCROLL): it starts on the card's way up and is finished with the card held; then its pieces
 *   drift, a CSS animation that is only started and paused here (IDLE_ATTR).
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; the objects
 *   are finished.
 *
 * Only transforms and opacity move, and --grow, which is a piece's height in its transform (index.css).
 * Everything is reverted on unmount.
 */

/** On an object, from the first time it is whole: "run" while it is whole and in view, "pause" once the next card
 *  is over it or the tab is hidden, "wait" while it is being taken apart again (index.css). */
export const IDLE_ATTR = "data-model-idle";
export const idleFor = (at: { isActive: boolean; progress: number }, hidden: boolean): "run" | "pause" | "wait" =>
  at.isActive ? (hidden ? "pause" : "run") : at.progress > 0 ? "pause" : "wait";

type Timeline = ReturnType<GsapModules["gsap"]["timeline"]>;
type Parts = (name: string) => HTMLElement[];

/** A length in a model's units as px, read again on every refresh (.model-camera in index.css). */
const px = (look: Look, units: number) => (_: number, slab: Element) => {
  const box = slab.closest(".model")!;
  return units * look.scale * Math.min(box.clientWidth / VIEW.width, box.clientHeight / VIEW.height);
};
/** A piece's single faces fade in, never the piece: Safari draws a faded 3D group flat. Its lime waits. */
const FACES = ".rp-face:not(.model-lime .rp-face)";
const show = (t: Timeline, slab: Element, at: number, duration = 0.045) => t.fromTo(slab.querySelectorAll(FACES), { opacity: 0 }, { opacity: 1, duration }, at);
/** A slab comes down onto the one under it, turning until it lies flat. */
function land(t: Timeline, look: Look, slab: Element, at: number, way: number, duration = 0.16, fade?: number) {
  show(t, slab, at, fade);
  t.fromTo(slab, { z: px(look, look.drop) }, { z: 0, duration, ease: "power2.out" }, at);
  t.fromTo(slab, { rotation: way * look.twist, rotationX: way * look.tip }, { rotation: 0, rotationX: 0, duration, ease: "power2.out" }, at);
}
/** A cell or a column rises out of the ground. */
function grow(t: Timeline, piece: Element, at: number, duration: number) {
  show(t, piece, at);
  t.fromTo(piece, { "--grow": 0.03 }, { "--grow": 1, duration, ease: "power2.out" }, at);
}
/** What is lime itself does not fade in, which would show paler limes on the way: it is there or it is not. */
const AT_ONCE = 0.001;
/** What every object does: it turns a little all the while, its shadow comes, and at the end its lime lights up,
 *  all at once or in a ripple (`step` from one light to the next). */
function frame(t: Timeline, look: Look, parts: Parts, step = 0) {
  t.fromTo(parts("object"), { rotation: look.turnFrom }, { rotation: look.turn, duration: 1 }, 0);
  t.fromTo(parts("shadow"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.04);
  const lights = [...parts("light"), ...parts("lime").flatMap((lime) => Array.from(lime.querySelectorAll(".rp-face")))];
  if (!step) return void t.fromTo(lights, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: "sine.inOut" }, 0.85);
  lights.forEach((light, i) => t.fromTo(light, { opacity: 0 }, { opacity: 1, duration: 0.15 - (lights.length - 1) * step, ease: "sine.inOut" }, 0.85 + i * step));
}

/** Each object's timeline, from 0 to 1. The slabs come in the order they are drawn: from the ground up. */
export const BUILD: Record<Sector, (t: Timeline, parts: Parts) => void> = {
  // The plate is there first; the cells rise in a ripple, from the centre outwards; then they light the same way.
  incubators(t, parts) {
    frame(t, lookOf("incubators"), parts, 0.015);
    const [plate, ...cells] = parts("slab");
    show(t, plate!, 0);
    cells.forEach((cell, i) => {
      const { wave } = CELLS[i]!;
      grow(t, cell, wave * 0.18 + (wave ? ((i - 1) % 6) * 0.022 : 0), 0.2);
    });
  },
  // The slabs come down one on another, each settling flat as the next few follow: the screw, the neck, the dome,
  // the cap; when the last lies still the filament lights.
  accelerators(t, parts) {
    const look = lookOf("accelerators");
    frame(t, look, parts);
    parts("slab").forEach((slab, i, { length }) => land(t, look, slab, (i * 0.67) / (length - 1), i % 2 ? -1 : 1));
  },
  // The crown, slab by slab, the board on it, its lime button and cord; then the lime tassel swings in and hangs.
  universities(t, parts) {
    const look = lookOf("universities");
    frame(t, look, parts);
    const [tassel] = parts("tassel");
    const links = Array.from(tassel!.querySelectorAll('[data-part="slab"]'));
    const times = [0, 0.1, 0.2, 0.3, 0.44, 0.58, 0.58];
    parts("slab")
      .filter((slab) => !links.includes(slab))
      .forEach((slab, i) => land(t, look, slab, times[i]!, i % 2 ? -1 : 1, i === 4 ? 0.2 : 0.14, i > 4 ? AT_ONCE : undefined));
    links.forEach((link) => show(t, link, 0.62, AT_ONCE));
    t.fromTo(tassel!, { rotationY: -40 }, { rotationY: 13, duration: 0.13, ease: "sine.inOut" }, 0.62);
    t.to(tassel!, { rotationY: 0, duration: 0.1, ease: "sine.inOut" }, 0.75);
  },
  // The steps, then the columns out of them one after another, then the roof, down to its lowest slab first.
  government(t, parts) {
    const look = lookOf("government");
    frame(t, look, parts);
    const [first, last] = [HALL.steps.length, HALL.steps.length + HALL.columns.length];
    parts("slab").forEach((slab, i) => {
      if (i < first) land(t, look, slab, i * 0.08, i % 2 ? -1 : 1, 0.14);
      else if (i < last) grow(t, slab, 0.24 + (i - first) * 0.05, 0.16);
      else land(t, look, slab, 0.62 + (i - last) * 0.03, i % 2 ? -1 : 1, 0.14);
    });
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
        const idles: (() => void)[] = [];
        const onHidden = () => idles.forEach((tell) => tell());
        const media = gsap.context(() => {
          el.querySelectorAll<HTMLElement>("[data-sector-card]").forEach((card) => {
            const art = card.querySelector<HTMLElement>("[data-sector]")!;
            const model = art.querySelector<HTMLElement>(".model")!;
            const { start, build } = SECTOR_SCROLL;
            const mark = card.parentElement!.querySelector("[data-sector-mark]");
            const begins = () => `top ${Math.round(screenHeight() * start)}px`;
            const gone = () => `bottom ${Math.round(screenHeight() * 0.4)}px`;
            const timeline = gsap.timeline({
              defaults: { ease: "none" },
              scrollTrigger: {
                trigger: mark,
                start: begins,
                end: () => `+=${Math.round(screenHeight() * build)}`,
                scrub: true,
                invalidateOnRefresh: true,
              },
            });
            BUILD[art.dataset.sector as Sector](timeline, (name) => Array.from(art.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)));
            timeline.set({}, {}, 1);
            // It drifts from the moment it is whole until the next card, by then half over it, starts on its own: no
            // two are ever moving at once. The last one drifts until it has left the window (40% is the space below it).
            const tell = (at: { isActive: boolean; progress: number }) => {
              const idle = idleFor(at, document.hidden);
              if (idle !== "wait" || model.hasAttribute(IDLE_ATTR)) model.setAttribute(IDLE_ATTR, idle);
            };
            const next = card.parentElement!.nextElementSibling?.querySelector("[data-sector-mark]");
            const whole = ScrollTrigger.create({ trigger: next ?? el, start: () => timeline.scrollTrigger!.end, end: next ? begins : gone, invalidateOnRefresh: true, onToggle: tell, onLeaveBack: tell, onRefresh: tell });
            idles.push(() => tell(whole));
            // A model is many layers: it is only there from its first piece until the next card, held over it, covers
            // it whole (or, the last one, until it has left the window).
            const held = () => parseFloat(getComputedStyle(card).top) || 0;
            const there = ({ isActive }: { isActive: boolean }) => void (model.style.visibility = isActive ? "" : "hidden");
            ScrollTrigger.create({ trigger: mark, start: begins, endTrigger: next ?? el, end: next ? () => `top ${held()}px` : gone, invalidateOnRefresh: true, onToggle: there, onRefresh: there });
          });
        });
        document.addEventListener("visibilitychange", onHidden);
        ScrollTrigger.refresh();
        undo = () => {
          document.removeEventListener("visibilitychange", onHidden);
          media.revert();
          el.querySelectorAll<HTMLElement>(".model").forEach((model) => {
            model.removeAttribute(IDLE_ATTR);
            model.style.visibility = "";
          });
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
