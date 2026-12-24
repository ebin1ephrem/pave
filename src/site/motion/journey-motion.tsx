import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  HOP_HEIGHT,
  JOURNEY_TIMING,
  LIFT,
  PITCH,
  SCENE,
  cameraMoves,
  journeySchedule,
  stopRoad,
  viewAtStop,
  type JourneyView,
} from "@/site/components/journey-geometry";
import { CLIMB_WIDE_QUERY, DIMMED, climbMode, type ClimbMode } from "./climb-motion";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for "The journey" (src/site/components/journey.tsx): a CSS 3D road with five waypoints.
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the climb's query): the stage pins at the centre
 *   of the screen for four extra screens of scrolling, and one timeline is scrubbed to it. The ball
 *   starts at waypoint 1, whose card stands lifted with its number chip in the accent; the other
 *   cards and the gates wait unseen. The ball rolls along the road to each next waypoint and hops
 *   there; the card appears as the ball nears it, and lifts with its chip turning lime as the ball
 *   lands. The card it left settles and dims (its plate and chip to the climb's DIMMED; its title from
 *   ink to muted, still 4.5:1). Between waypoints the camera sways a few degrees left or right and
 *   follows the ball a little, eased like the climb's turns; on the long leg to waypoint 5 it moves
 *   back to frame the near stretch, where the gates rise one by one as the ball nears them. At the
 *   end it settles on the final view, everything at full strength: the static page. Cards, gates and
 *   the ball are turned back by exactly the camera's turn, in the same tweens, so they face the
 *   viewer. The extra scroll is reserved by the section itself and ScrollTrigger pins with pinSpacing
 *   off, as the climb does, so nothing jumps.
 * - "rise" (touch, coarse pointer or small screen, motion allowed): the plain vertical list. Each item
 *   fades and rises once as it comes into view, in 350 ms.
 * - "static" (reduced motion, or GSAP failed to load): the final view on wide screens, the plain list
 *   on small ones, as rendered.
 *
 * Only transform and opacity are animated (and the titles' one CSS variable). Nothing loops and nothing
 * moves on its own: the pin is scrubbed, the rise plays once. Everything is killed and reverted on
 * unmount and on a mode change.
 */

export type JourneyMode = ClimbMode;
export type JourneyLayout = "scene" | "list";
export const JOURNEY_RESERVE_ATTR = "data-journey-reserve";
/** The climb's query: wide enough for the scene, and tall enough for the pinned stage to fit. */
export const JOURNEY_WIDE_QUERY = CLIMB_WIDE_QUERY;
/** The extra scroll the pin plays over, in screens (the section's reserve is h-[400vh]). */
export const PIN_SCREENS = 4;
/** The ease of every camera move: the yaw, the dolly and the billboards' counter-turn share it. */
export const TURN_EASE = "sine.inOut";
/** The ball's squash on landing, and its contact shadow at the top of a hop (as the climb's). */
export const SQUASH = { scaleX: 1.12, scaleY: 0.78 } as const;
export const SHADOW_AT_APEX = { scale: 0.55, opacity: 0.35 } as const;
/** How far a gate rises as it appears (units). */
export const GATE_RISE = 14;
/** The one-time rise on small screens and touch. */
export const JOURNEY_RISE = { durationS: 0.35, risePx: 12 } as const;

/** The scene on wide screens, with or without motion; the plain list on small screens and touch. */
export const journeyLayout = (mode: JourneyMode, wide: boolean): JourneyLayout => (mode !== "rise" && wide ? "scene" : "list");

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(JOURNEY_WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export function useJourneyMotion() {
  const stage = useRef<HTMLDivElement>(null);
  const reserve = useRef<HTMLDivElement>(null);
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  const wide = useWide();
  const [failed, setFailed] = useState(false);
  const mode = climbMode({ motion, fine, wide, failed });
  const layout = journeyLayout(mode, wide);
  const enabled = mode !== "static";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = stage.current;
        if (cancelled || !el) return;
        const all = <T extends HTMLElement>(selector: string) => Array.from(el.querySelectorAll<T>(selector));

        if (mode === "pin") {
          const space = reserve.current;
          const scene = el.querySelector<HTMLElement>(".journey-scene");
          const yaw = el.querySelector<HTMLElement>("[data-journey-yaw]");
          const dolly = el.querySelector<HTMLElement>("[data-journey-dolly]");
          const ball = el.querySelector<HTMLElement>("[data-journey-ball]");
          const contact = el.querySelector<HTMLElement>("[data-journey-contact]");
          const caption = el.querySelector<HTMLElement>("[data-journey-caption]");
          const stops = all("[data-journey-stop]");
          const cards = stops.map((s) => s.querySelector<HTMLElement>("[data-journey-card]")!);
          const shadows = stops.map((s) => s.querySelector<HTMLElement>("[data-journey-shadow]")!);
          const plates = stops.map((s) => s.querySelector<HTMLElement>("[data-journey-plate]")!);
          const plateBgs = stops.map((s) => s.querySelector<HTMLElement>("[data-journey-plate-bg]")!);
          const limes = stops.map((s) => s.querySelector<HTMLElement>("[data-journey-lime]")!);
          const gateItems = all("[data-journey-gate]");
          const gateCards = gateItems.map((g) => g.querySelector<HTMLElement>("[data-journey-gate-card]")!);
          const gatePlates = gateItems.map((g) => g.querySelector<HTMLElement>("[data-journey-gate-plate]")!);
          const gateShadows = gateItems.map((g) => g.querySelector<HTMLElement>("[data-journey-shadow]")!);
          const parts = [...cards, ...shadows, ...plates, ...plateBgs, ...limes, ...gateCards, ...gatePlates, ...gateShadows];
          if (!space || !scene || !yaw || !dolly || !ball || !contact || !caption || stops.length !== 5 || gateItems.length !== 3 || parts.some((p) => !p)) return;
          /** Units to px, read again on every refresh (invalidateOnRefresh), so a resize keeps the ball on the road. */
          const px = (units: number) => () => (units * scene.clientWidth) / SCENE.width;
          /** Everything that faces the viewer: turned back by the camera's yaw, tilted back by its pitch. */
          const billboards = [...cards, ...gateCards, caption, ball];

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

          // The start: the first view; the ball at waypoint 1, its card lifted and lime; nothing else seen.
          const first = viewAtStop(1);
          const road1 = stopRoad(1);
          timeline.set(yaw, { rotationY: first.yaw }, 0);
          timeline.set(dolly, { x: px(-first.tx), z: px(-first.tz) }, 0);
          timeline.set(billboards, { rotationY: -first.yaw, rotationX: PITCH }, 0);
          timeline.set(ball, { x: px(road1.x), y: 0, z: px(road1.z), opacity: 1 }, 0);
          timeline.set(contact, { x: px(road1.x), y: px(-0.6), z: px(road1.z), rotationX: 90, opacity: 1 }, 0);
          stops.forEach((_, i) => {
            timeline.set([cards[i]!, shadows[i]!], { opacity: i === 0 ? 1 : 0 }, 0);
            timeline.set(plates[i]!, { y: i === 0 ? px(-LIFT) : 0, "--journey-ink": 1 }, 0);
            timeline.set(plateBgs[i]!, { opacity: 1 }, 0);
            timeline.set(limes[i]!, { opacity: i === 0 ? 1 : 0 }, 0);
          });
          timeline.set([...gateCards, ...gateShadows, caption], { opacity: 0 }, 0);
          timeline.set(gatePlates, { y: px(GATE_RISE) }, 0);

          /** A camera move: the yaw and the dolly, and every billboard turned back by the same yaw, in one timing. */
          const move = (view: JourneyView, at: number, duration: number) => {
            const turn = { duration, ease: TURN_EASE };
            timeline.to(yaw, { rotationY: view.yaw, ...turn }, at);
            timeline.to(dolly, { x: px(-view.tx), z: px(-view.tz), ...turn }, at);
            timeline.to(billboards, { rotationY: -view.yaw, ...turn }, at);
          };
          for (const m of cameraMoves()) move(m.view, m.at, m.duration);

          const { beats } = journeySchedule();
          for (const beat of beats) {
            if (beat.kind === "roll") {
              // Along the road at a steady speed, corner by corner; the card ahead appears as the ball nears it.
              beat.points.slice(1).forEach((p, j) => {
                const at = beat.at + beat.times[j]!;
                const duration = beat.times[j + 1]! - beat.times[j]!;
                timeline.to([ball, contact], { x: px(p.x), z: px(p.z), duration }, at);
              });
              const i = beat.stop - 1;
              timeline.to([cards[i]!, shadows[i]!], { opacity: 1, duration: JOURNEY_TIMING.reveal }, beat.at + beat.duration - JOURNEY_TIMING.reveal);
              continue;
            }
            if (beat.kind === "gate") {
              const i = beat.gate - 1;
              const show = i === 0 ? [gateCards[i]!, gateShadows[i]!, caption] : [gateCards[i]!, gateShadows[i]!];
              timeline.to(show, { opacity: 1, duration: JOURNEY_TIMING.gate }, beat.at);
              timeline.to(gatePlates[i]!, { y: 0, duration: JOURNEY_TIMING.gate, ease: "power2.out" }, beat.at);
              continue;
            }
            if (beat.kind === "hop") {
              const up = beat.at;
              const land = up + JOURNEY_TIMING.up + JOURNEY_TIMING.down;
              const i = beat.stop - 1;
              timeline
                .to(ball, { y: px(-HOP_HEIGHT), duration: JOURNEY_TIMING.up, ease: "power1.out" }, up)
                .to(contact, { ...SHADOW_AT_APEX, duration: JOURNEY_TIMING.up, ease: "power1.out" }, up)
                .to(ball, { y: 0, duration: JOURNEY_TIMING.down, ease: "power1.in" }, up + JOURNEY_TIMING.up)
                .to(contact, { scale: 1, opacity: 1, duration: JOURNEY_TIMING.down, ease: "power1.in" }, up + JOURNEY_TIMING.up)
                .to(ball, { ...SQUASH, duration: JOURNEY_TIMING.squash }, land)
                .to(ball, { scaleX: 1, scaleY: 1, duration: JOURNEY_TIMING.squash }, land + JOURNEY_TIMING.squash);
              // Reached: the card lifts and its chip turns lime. The card left behind settles and dims.
              timeline.to(plates[i]!, { y: px(-LIFT), duration: JOURNEY_TIMING.dim, ease: "power2.out" }, land - 0.1);
              timeline.to(limes[i]!, { opacity: 1, duration: JOURNEY_TIMING.dim }, land - 0.1);
              timeline.to(plates[i - 1]!, { y: 0, "--journey-ink": 0, duration: JOURNEY_TIMING.dim }, land - 0.1);
              timeline.to([plateBgs[i - 1]!, limes[i - 1]!], { opacity: DIMMED, duration: JOURNEY_TIMING.dim }, land - 0.1);
              continue;
            }
            // The end: everything back to full strength, settled, as on the static page.
            timeline.to(plates, { y: 0, "--journey-ink": 1, duration: JOURNEY_TIMING.dim }, beat.at);
            timeline.to([...plateBgs, ...limes], { opacity: 1, duration: JOURNEY_TIMING.dim }, beat.at);
          }
          // Other triggers on the page (the thread line, the climb, heading reveals) measure again with the pin in place.
          ScrollTrigger.refresh();
          const touched = [yaw, dolly, ball, contact, caption, ...parts];
          undo = () => {
            timeline.scrollTrigger?.kill(true);
            timeline.kill();
            gsap.set(touched, { clearProps: "all" });
            ScrollTrigger.refresh();
          };
          return;
        }

        const items = [...all("[data-journey-stop]"), el.querySelector<HTMLElement>(".journey-caption")!, ...all("[data-journey-gate]")].filter(Boolean);
        const rises = items.map((item) =>
          gsap.from(item, {
            y: JOURNEY_RISE.risePx,
            opacity: 0,
            duration: JOURNEY_RISE.durationS,
            ease: "power2.out",
            scrollTrigger: { trigger: item, start: "top 92%", once: true },
          }),
        );
        undo = () => {
          for (const t of rises) {
            t.scrollTrigger?.kill();
            t.kill();
          }
          gsap.set(items, { clearProps: "transform,opacity" });
        };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled, mode]);

  return { stage, reserve, mode, layout };
}
