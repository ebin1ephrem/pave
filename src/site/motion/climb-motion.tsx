import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { BALL_RADIUS, BAND_STEPS, CLIMB_VIEWS, SCENE, bandOf, topCentre, turnAngle, viewBefore, viewForBand, type BandIndex, type ClimbView } from "@/site/components/climb-geometry";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for "The climb" (src/site/components/climb.tsx): a CSS 3D staircase.
 *
 * - "pin" (wide screen, fine pointer, motion allowed): the stage pins at the centre of the screen for
 *   three extra screens of scrolling, and one timeline is scrubbed to it. The object starts at the
 *   default view with column 1 in place and the ball on it; the other columns wait slightly
 *   scattered and faint. The ball hops up the steps (a short arc, then a small squash on landing)
 *   and each column settles just before the ball lands on it; column 4's accent fades in as the ball
 *   lands. After columns 3 and 6 the object turns to the next view; after column 9 it turns on to the
 *   default view again. The view holds during hops. The ball is turned back by exactly the object's
 *   turn, in the same tweens' timing, so it always faces the viewer as a round ball.
 *   Columns outside the current group are dimmed on their skins (never on an element with 3D
 *   children, or on the group that moves), and the list row of the current group is marked.
 *   The extra scroll is reserved by the section itself (rendered before the first paint) and
 *   ScrollTrigger pins with pinSpacing off: its pin spacer keeps the stage's own place, so nothing
 *   jumps when the pin starts or ends, or when GSAP arrives.
 * - "rise" (touch, coarse pointer or small screen, motion allowed): no pin. Each column fades and
 *   rises once as it comes into view, in 350 ms.
 * - "static" (reduced motion, or GSAP failed to load): the finished staircase and list, as rendered.
 *
 * Only transform and opacity are animated (and the rows' two CSS variables). Nothing loops and
 * nothing moves on its own: the pin is scrubbed, the rise plays once. Everything is killed and
 * reverted on unmount (a route change unmounts the page) and on a mode change.
 */

export type ClimbMode = "static" | "pin" | "rise";
export const CLIMB_RESERVE_ATTR = "data-climb-reserve";
/** Wide enough for the two-column layout, and tall enough for the pinned stage to fit (below 700px
 *  of height the section uses the rise, as on small screens). */
export const CLIMB_WIDE_QUERY = "(min-width: 1024px) and (min-height: 700px)";

/** Where each column starts in the pin: offset (units), turned (degrees), faint. Fixed, not random. */
export const CLIMB_SCATTER = [
  { x: -60, y: 50, rotation: -6 },
  { x: 40, y: -40, rotation: 4 },
  { x: -30, y: 70, rotation: -3 },
  { x: 70, y: -60, rotation: 5 },
  { x: -50, y: 40, rotation: -5 },
  { x: 30, y: -70, rotation: 3 },
  { x: -70, y: 60, rotation: -4 },
  { x: 50, y: -30, rotation: 6 },
  { x: -20, y: 80, rotation: -2 },
] as const;
/** Unbuilt columns are invisible until they settle. */
export const CLIMB_START_OPACITY = 0;
/** Timeline units. A hop: the column settles (0 to 0.8), the ball rises (0.2 to 0.7) and comes down
 *  (0.7 to 1.2, landing just after the column is in place), then squashes and recovers. A glide is
 *  the object's turn between groups: `glide` units for every 45 degrees it sweeps (so the last,
 *  90-degree turn takes twice as long and turns no faster). Labels fade in `label` units. */
export const CLIMB_TIMING = { hop: 1.5, settle: 0.8, up: 0.5, down: 0.5, squash: 0.12, accent: 0.25, glide: 4, rows: 0.4, label: 0.4 } as const;
/** How long a turn takes, from its angle: `glide` per 45 degrees, never less than one `glide`. */
export const glideUnits = (from: ClimbView, to: ClimbView) => CLIMB_TIMING.glide * Math.max(1, turnAngle(from, to) / 45);
/** The ease of every turn: the object's, and the ball's and the labels' counter-turn, share it. */
export const TURN_EASE = "sine.inOut";
/** How high the ball's arc rises above the higher of its two tops (units). */
export const HOP_HEIGHT = 24;
/** The ball's squash on landing. */
export const SQUASH = { scaleX: 1.12, scaleY: 0.78 } as const;
/** How far the ball's centre drops in the squash (units), so its lowest point stays on the step. */
export const SQUASH_DROP = BALL_RADIUS * (1 - SQUASH.scaleY);
/** The contact shadow at the top of a hop. */
export const SHADOW_AT_APEX = { scale: 0.55, opacity: 0.35 } as const;
/** Built columns outside the current group. */
export const DIMMED = 0.45;
/** The extra scroll the pin plays over, in screens (the section's reserve is h-[400vh]). */
export const PIN_SCREENS = 4;

export type ClimbBeat = { kind: "hop"; step: number; at: number } | { kind: "glide"; to: BandIndex | "final"; at: number; duration: number };

/** The order of the story: hops to 2 and 3, glide, 4 to 6, glide, 7 to 9, then the pull back. */
export function climbSchedule(): { beats: ClimbBeat[]; total: number } {
  const beats: ClimbBeat[] = [];
  let at = 0;
  for (let step = 2; step <= 9; step++) {
    if (step === 4 || step === 7) {
      const to = bandOf(step);
      const duration = glideUnits(viewBefore(to), viewForBand(to));
      beats.push({ kind: "glide", to, at, duration });
      at += duration;
    }
    beats.push({ kind: "hop", step, at });
    at += CLIMB_TIMING.hop;
  }
  const duration = glideUnits(viewBefore("final"), viewForBand("final"));
  beats.push({ kind: "glide", to: "final", at, duration });
  at += duration;
  return { beats, total: at };
}

/** The one-time rise on small screens and touch. */
export const CLIMB_RISE = { durationS: 0.35, risePx: 12 } as const;

export function climbMode(s: { motion: boolean; fine: boolean; wide: boolean; failed: boolean }): ClimbMode {
  if (!s.motion || s.failed) return "static";
  return s.fine && s.wide ? "pin" : "rise";
}

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(CLIMB_WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export function useClimbMotion(stage: RefObject<HTMLElement>, reserve: RefObject<HTMLElement>): { mode: ClimbMode } {
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  const wide = useWide();
  const [failed, setFailed] = useState(false);
  const mode = climbMode({ motion, fine, wide, failed });
  const enabled = mode !== "static";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = stage.current;
        if (cancelled || !el) return;
        const columns = Array.from(el.querySelectorAll<HTMLElement>("[data-climb-step]")).sort(
          (a, b) => Number(a.dataset.climbStep) - Number(b.dataset.climbStep),
        );
        const facesOf = (column: HTMLElement) => Array.from(column.querySelectorAll<HTMLElement>(".climb-face"));
        const skinsOf = (column: HTMLElement) => Array.from(column.querySelectorAll<HTMLElement>("[data-climb-face]"));

        if (mode === "pin") {
          const space = reserve.current;
          const scene = el.querySelector<HTMLElement>(".climb-scene");
          const tilt = el.querySelector<HTMLElement>("[data-climb-tilt]");
          const object = el.querySelector<HTMLElement>("[data-climb-object]");
          const ball = el.querySelector<HTMLElement>("[data-climb-ball]");
          const contact = el.querySelector<HTMLElement>("[data-climb-contact]");
          const accents = Array.from(el.querySelectorAll<HTMLElement>("[data-climb-accent]"));
          const rows = Array.from(el.querySelectorAll<HTMLElement>("[data-climb-row]"));
          const cards = Array.from(el.querySelectorAll<HTMLElement>("[data-climb-label-card]"));
          const stems = Array.from(el.querySelectorAll<HTMLElement>("[data-climb-label-stem]"));
          const labels = [0, 1, 2].map((i) => [cards[i]!, stems[i]!]);
          if (!space || !scene || !tilt || !object || !ball || !contact || columns.length !== 9 || rows.length !== BAND_STEPS.length || cards.length !== 3 || stems.length !== 3) return;
          /** Units to px, read again on every refresh (invalidateOnRefresh), so a resize keeps the ball on the tops. */
          const px = (units: number) => () => (units * scene.clientWidth) / SCENE.width;
          const skinOpacity = (step: number, band: BandIndex | "final") => (band === "final" || bandOf(step) === band ? 1 : DIMMED);
          const rowState = (row: number, band: BandIndex | "final") =>
            band === "final" || row < band
              ? { "--climb-row-ink": 1, "--climb-row-rule": 0 }
              : row === band
                ? { "--climb-row-ink": 1, "--climb-row-rule": 1 }
                : { "--climb-row-ink": 0, "--climb-row-rule": 0 };

          const timeline = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: el,
              pin: el,
              pinSpacing: false,
              start: "center center",
              end: () => `+=${space.offsetHeight}`,
              scrub: true,
              invalidateOnRefresh: true,
            },
          });

          // The start: the default view, column 1 in place with the ball on it.
          const first = CLIMB_VIEWS[1];
          const top1 = topCentre(1);
          timeline.set(tilt, { rotationX: -first.elevation }, 0);
          timeline.set(object, { rotationY: first.azimuth }, 0);
          timeline.set(ball, { x: px(top1.x), y: px(top1.y), z: 0, opacity: 1 }, 0);
          timeline.set([ball, ...cards], { rotationY: -first.azimuth, rotationX: first.elevation }, 0);
          timeline.set(stems, { rotationY: -first.azimuth }, 0);
          // Only the current group's label shows: the first from the start.
          labels.forEach((label, i) => timeline.set(label, { opacity: i === 0 ? 1 : 0 }, 0));
          timeline.set(contact, { x: px(top1.x), y: px(top1.y - 0.6), z: 0, rotationX: 90, opacity: 1 }, 0);
          columns.forEach((column, i) => {
            timeline.set(skinsOf(column), { opacity: skinOpacity(i + 1, 0) }, 0);
            if (i === 0) return;
            const from = CLIMB_SCATTER[i] ?? CLIMB_SCATTER[0];
            timeline.set(column, { x: px(from.x), y: px(from.y), rotation: from.rotation }, 0);
            timeline.set(facesOf(column), { opacity: CLIMB_START_OPACITY }, 0);
          });
          rows.forEach((row, i) => timeline.set(row, rowState(i, 0), 0));
          if (accents.length) timeline.set(accents, { opacity: 0 }, 0);

          /** A turn to a view: the object, and the ball and labels turned back by the same amount, in one
           *  timing. The stems turn back about the vertical only, so they stay upright in object space. */
          const glide = (view: ClimbView, at: number, duration: number) => {
            const turn = { duration, ease: TURN_EASE };
            timeline.to(object, { rotationY: view.azimuth, ...turn }, at);
            timeline.to(tilt, { rotationX: -view.elevation, ...turn }, at);
            timeline.to([ball, ...cards], { rotationY: -view.azimuth, rotationX: view.elevation, ...turn }, at);
            timeline.to(stems, { rotationY: -view.azimuth, ...turn }, at);
          };

          for (const beat of climbSchedule().beats) {
            if (beat.kind === "glide") {
              glide(viewForBand(beat.to), beat.at, beat.duration);
              // The current label fades out as the turn starts; the next fades in as it finishes (all
              // three at the end, as in the static final view).
              const leaving = beat.to === "final" ? 2 : beat.to - 1;
              timeline.to(labels[leaving]!, { opacity: 0, duration: CLIMB_TIMING.label }, beat.at);
              const arriving = beat.to === "final" ? labels.flat() : labels[beat.to]!;
              timeline.to(arriving, { opacity: 1, duration: CLIMB_TIMING.label }, beat.at + beat.duration - CLIMB_TIMING.label);
              columns.forEach((column, i) => timeline.to(skinsOf(column), { opacity: skinOpacity(i + 1, beat.to), duration: CLIMB_TIMING.rows }, beat.at));
              rows.forEach((row, i) => timeline.to(row, { ...rowState(i, beat.to), duration: CLIMB_TIMING.rows }, beat.at));
              continue;
            }
            const from = topCentre(beat.step - 1);
            const to = topCentre(beat.step);
            const column = columns[beat.step - 1]!;
            const apex = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - HOP_HEIGHT };
            const up = beat.at + 0.2;
            const land = up + CLIMB_TIMING.up + CLIMB_TIMING.down;
            timeline
              .to(column, { x: 0, y: 0, rotation: 0, duration: CLIMB_TIMING.settle, ease: "power2.out" }, beat.at)
              .to(facesOf(column), { opacity: 1, duration: CLIMB_TIMING.settle }, beat.at)
              .to(ball, { x: px(apex.x), y: px(apex.y), duration: CLIMB_TIMING.up, ease: "power1.out" }, up)
              .to(contact, { x: px(apex.x), ...SHADOW_AT_APEX, duration: CLIMB_TIMING.up, ease: "power1.out" }, up)
              .to(ball, { x: px(to.x), y: px(to.y), duration: CLIMB_TIMING.down, ease: "power1.in" }, up + CLIMB_TIMING.up)
              .to(contact, { x: px(to.x), y: px(to.y - 0.6), scale: 1, opacity: 1, duration: CLIMB_TIMING.down, ease: "power1.in" }, up + CLIMB_TIMING.up)
              .to(ball, { ...SQUASH, y: px(to.y + SQUASH_DROP), duration: CLIMB_TIMING.squash }, land)
              .to(ball, { scaleX: 1, scaleY: 1, y: px(to.y), duration: CLIMB_TIMING.squash }, land + CLIMB_TIMING.squash);
            if (beat.step === 4 && accents.length) timeline.to(accents, { opacity: 1, duration: CLIMB_TIMING.accent }, land - 0.1);
          }
          // Other triggers on the page (the thread line, heading reveals) measure again with the pin in place.
          ScrollTrigger.refresh();
          const touched = [tilt, object, ball, contact, ...cards, ...stems, ...columns, ...columns.flatMap(facesOf), ...columns.flatMap(skinsOf), ...rows, ...accents];
          undo = () => {
            timeline.scrollTrigger?.kill(true);
            timeline.kill();
            gsap.set(touched, { clearProps: "all" });
            ScrollTrigger.refresh();
          };
          return;
        }

        const rises = columns.map((column) =>
          gsap
            .timeline({ scrollTrigger: { trigger: column, start: "top 92%", once: true } })
            .from(column, { y: CLIMB_RISE.risePx, duration: CLIMB_RISE.durationS, ease: "power2.out" }, 0)
            .from(facesOf(column), { opacity: 0, duration: CLIMB_RISE.durationS, ease: "power2.out" }, 0),
        );
        undo = () => {
          for (const t of rises) {
            t.scrollTrigger?.kill();
            t.kill();
          }
          gsap.set([...columns, ...columns.flatMap(facesOf)], { clearProps: "transform,opacity" });
        };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled, mode, stage, reserve]);

  return { mode };
}
