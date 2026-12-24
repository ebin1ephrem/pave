import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BLOCKS,
  BOX,
  CAMERA,
  CELL_RISE,
  CELL_SCALE,
  CELL_SINK,
  DIMENSIONS,
  ENDLINE,
  EVIDENCE,
  FADE,
  FLAG,
  MORE,
  OVERRIDDEN,
  POSES,
  RAMP_DROP,
  REVIEWED,
  ANSWERED,
  SLIP,
  TAG,
  TIER,
  TIER_RISE,
  TIMES,
  TOTAL,
  VERDICTS,
  WEAKEST,
  stepStart,
} from "@/site/components/roadmap-geometry";
import { CLIMB_WIDE_QUERY, DIMMED, climbMode, type ClimbMode } from "./climb-motion";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for "The roadmap" (src/site/components/roadmap.tsx): the venture profile as a 3D model,
 * acting out each step while its text shows in the side margin.
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the climb's query): the stage, 100vh high, pins
 *   for six extra screens of scrolling, and one timeline is scrubbed to it. Each block has STEP units:
 *   the last block's text fades out, the camera moves to the block's own pose (pan, dolly, tilt, yaw,
 *   all sine.inOut), and the next block's text fades in on the other side. The model, by block:
 *   1. the cohort rises out of the ground one prism at a time into a honeycomb; an invitation lands on each;
 *   2. the others sink away and the centre one grows into the venture; six columns grow from its corners
 *      one after another; an evidence slab slides in and clips to each; a bookmark flag drops on the base;
 *   3. accepted slabs turn lime and lock flush; the weak one turns hollow and its column steps down a
 *      notch; the one sent back for more peels off and floats away; one column steps up a notch and a
 *      slip (the written reason) clips on;
 *   4. the other columns dim; a dashed target outline appears on the weakest column and a lime
 *      three-step ramp climbs it;
 *   5. the weakest column grows to the target; the venture rises to the Endline, leaving the Benchmark
 *      and Midline as outlines; a lime line rises through the weakest column of all three;
 *   6. the tiers settle: the final frame, which is the CSS itself.
 *   The extra scroll is reserved by the section itself and ScrollTrigger pins with pinSpacing off, as
 *   the climb does, so nothing jumps.
 * - "rise" (touch, coarse pointer or small screen, motion allowed): the plain list under a small final
 *   frame. Each block fades and rises once as it comes into view, in 350 ms.
 * - "static" (reduced motion, or GSAP failed to load): the final frame with all the text, in two
 *   columns on wide screens and as the plain list on small ones.
 *
 * Only transform and opacity are animated: heights change by stretching, shapes by cross-fading faces.
 * Opacity is only ever set on faces and text, never on an element with 3D children. Nothing loops and
 * nothing moves on its own: the pin is scrubbed, the rise plays once. Everything is killed and reverted
 * on unmount and on a mode change.
 */

export type RoadmapMode = ClimbMode;
export type RoadmapLayout = "pin" | "columns" | "list";
export const ROADMAP_RESERVE_ATTR = "data-roadmap-reserve";
/** The climb's query: wide enough for the margins, and tall enough for the pinned stage to fit. */
export const ROADMAP_WIDE_QUERY = CLIMB_WIDE_QUERY;
/** Where the pinned stage's top sits: below the floating site header (--roadmap-top in the CSS). */
export const ROADMAP_TOP = 80;
/** The extra scroll the pin plays over, in screens (the section's reserve is h-[600vh]). */
export const PIN_SCREENS = 6;
/** The ease of every camera and tier move. */
export const TURN_EASE = "sine.inOut";
/** How far a block of text moves as it fades (px). */
export const TEXT_SHIFT = 12;
/** The one-time rise on small screens and touch. */
export const ROADMAP_RISE = { durationS: 0.35, risePx: 12 } as const;

/** Pinned with motion; two columns without motion on wide screens; the plain list otherwise. */
export const roadmapLayout = (mode: RoadmapMode, wide: boolean): RoadmapLayout => (mode === "pin" ? "pin" : mode === "static" && wide ? "columns" : "list");

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(ROADMAP_WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

export function useRoadmapMotion() {
  const stage = useRef<HTMLDivElement>(null);
  const reserve = useRef<HTMLDivElement>(null);
  const motion = useMotion().enabled;
  const fine = useMotion({ disableOnCoarse: true }).enabled;
  const wide = useWide();
  const [failed, setFailed] = useState(false);
  const mode = climbMode({ motion, fine, wide, failed });
  const layout = roadmapLayout(mode, wide);
  const enabled = mode !== "static";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const el = stage.current;
        if (cancelled || !el) return;
        const one = (selector: string, root: ParentNode = el) => root.querySelector<HTMLElement>(selector);
        const all = (selector: string, root: ParentNode = el) => Array.from(root.querySelectorAll<HTMLElement>(selector));
        const texts = all("[data-roadmap-block] > [data-roadmap-text]");

        if (mode === "pin") {
          const space = reserve.current;
          const object = one("[data-roadmap-object]");
          // The floor layer and the model layer move as one: two cameras, two spins, two solid groups.
          const camera = all('[data-rp="camera"]');
          const spin = all('[data-rp="spin"]');
          const solid = all('[data-rp="solid"]');
          const base = one('[data-rp="base"]');
          const slip = one('[data-rp="slip"]');
          const flag = one('[data-rp="flag"]');
          const target = one('[data-rp="target"]');
          const thread = one('[data-rp="thread"]');
          const midline = one('[data-rp-ghost="2"]');
          const parts = [object, base, slip, flag, target, thread, midline];
          const byIndex = (name: string) => all(`[data-${name}]`).sort((a, b) => Number(a.getAttribute(`data-${name}`)) - Number(b.getAttribute(`data-${name}`)));
          const cells = byIndex("rp-cell");
          const tags = byIndex("rp-tag");
          const stretches = byIndex("rp-stretch");
          const slabs = byIndex("rp-slab");
          const ramps = byIndex("rp-ramp");
          if (!space || parts.some((p) => !p) || camera.length !== 2 || spin.length !== 2 || solid.length !== 2 || texts.length !== BLOCKS || cells.length !== 6 || tags.length !== 7 || stretches.length !== 6 || slabs.length !== 6 || ramps.length !== 3) return;
          const faces = (root: HTMLElement) => all(".rp-face", root);
          const face = (slab: HTMLElement, name: string) => one(`[data-rp-face="${name}"]`, slab)!;
          const columnFaces = (i: number) => all(`[data-rp-column="${i}"] .rp-face`);
          const ghostFaces = all("[data-rp-ghost] .rp-face");
          /** Units to px, read again on every refresh (invalidateOnRefresh), so a resize keeps the model in proportion. */
          const px = (units: number) => () => units * Math.min(object!.clientWidth / BOX.width, object!.clientHeight / BOX.height);
          const pose = (i: number) => ({ x: px(POSES[i]!.x), y: px(POSES[i]!.y), z: px(POSES[i]!.z), rotationX: POSES[i]!.tilt });

          const timeline = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: el,
              pin: el,
              pinSpacing: false,
              start: `top ${ROADMAP_TOP}px`,
              end: () => `+=${space.offsetHeight}`,
              scrub: true,
              invalidateOnRefresh: true,
            },
          });
          const T = TIMES;

          // The start: block 1's pose and text; the cohort below the ground; nothing of the venture yet.
          timeline.set(camera, pose(0), 0);
          timeline.set(spin, { rotation: POSES[0]!.yaw }, 0);
          texts.forEach((text, i) => timeline.set(text, { opacity: i === 0 ? 1 : 0, y: i === 0 ? 0 : TEXT_SHIFT }, 0));
          timeline.set([...cells, base], { z: px(-CELL_RISE) }, 0);
          timeline.set(base, { scale: CELL_SCALE }, 0);
          timeline.set([...cells.flatMap(faces), ...faces(base!)], { opacity: 0 }, 0);
          timeline.set(tags, { z: px(TAG.drop), opacity: 0 }, 0);
          timeline.set(stretches, { scaleY: 0.05 }, 0);
          timeline.set(DIMENSIONS.flatMap(columnFaces), { opacity: 0 }, 0);
          timeline.set(slabs, { x: 0, y: px(EVIDENCE.slide), z: 0, rotation: 0 }, 0);
          timeline.set(slabs.flatMap(faces), { opacity: 0 }, 0);
          timeline.set(flag, { z: px(FLAG.drop) }, 0);
          timeline.set(slip, { z: px(SLIP.drop) }, 0);
          timeline.set(ramps, { z: px(RAMP_DROP) }, 0);
          timeline.set([...faces(flag!), ...faces(slip!), ...faces(target!), ...ramps.flatMap(faces), ...ghostFaces], { opacity: 0 }, 0);
          timeline.set([...solid, midline], { x: 0, z: 0 }, 0);
          timeline.set(thread, { scaleY: 0, opacity: 0 }, 0);

          // Each next block: the last text fades out, the camera moves, the next text fades in.
          for (let block = 2; block <= BLOCKS; block++) {
            const at = stepStart(block);
            const move = { duration: CAMERA.lead + CAMERA.tail, ease: TURN_EASE };
            timeline.to(camera, { ...pose(block - 1), ...move }, at - CAMERA.lead);
            timeline.to(spin, { rotation: POSES[block - 1]!.yaw, ...move }, at - CAMERA.lead);
            timeline.to(texts[block - 2]!, { opacity: 0, y: -TEXT_SHIFT, duration: FADE.duration }, at - FADE.out);
            timeline.to(texts[block - 1]!, { opacity: 1, y: 0, duration: FADE.duration }, at + FADE.in);
          }

          // 1. The cohort rises out of the ground, one prism at a time; an invitation lands on each.
          [base!, ...cells].forEach((cell, i) => {
            const t = T.cellsRise.at + i * T.cellsRise.each;
            timeline.to(cell, { z: 0, duration: T.cellsRise.duration, ease: "power2.out" }, t);
            timeline.to(faces(cell), { opacity: 1, duration: T.cellsRise.duration / 2 }, t);
          });
          tags.forEach((tag, i) => timeline.to(tag, { z: 0, opacity: 1, duration: T.tagsLand.duration, ease: "power2.in" }, T.tagsLand.at + i * T.tagsLand.each));
          // 2. The others sink away; the centre one grows into the venture; columns, slabs, flag.
          timeline.to(cells, { z: px(-CELL_SINK), duration: T.cellsSink.duration, ease: "power2.in" }, T.cellsSink.at);
          timeline.to([...cells.flatMap(faces), ...tags], { opacity: 0, duration: T.cellsSink.duration }, T.cellsSink.at);
          timeline.to(base, { scale: 1, duration: T.baseGrows.duration, ease: TURN_EASE }, T.baseGrows.at);
          stretches.forEach((stretch, i) => {
            const t = T.columnsGrow.at + i * T.columnsGrow.each;
            // The faces show once the column stands clear of the base (no top lying in the base's plane).
            timeline.to(columnFaces(i), { opacity: 1, duration: T.columnsGrow.duration / 4 }, t + T.columnsGrow.duration / 4);
            timeline.to(stretch, { scaleY: ANSWERED[i], duration: T.columnsGrow.duration, ease: "power2.out" }, t);
          });
          slabs.forEach((slab, i) => {
            const t = T.slabsClip.at + i * T.slabsClip.each;
            timeline.to(slab, { y: px(EVIDENCE.gap), duration: T.slabsClip.duration, ease: "power2.out" }, t);
            timeline.to(face(slab, "neutral"), { opacity: 1, duration: T.slabsClip.duration / 2 }, t);
          });
          timeline.to(flag, { z: 0, duration: T.flagDrops.duration, ease: "power2.in" }, T.flagDrops.at);
          timeline.to(faces(flag!), { opacity: 1, duration: T.flagDrops.duration / 2 }, T.flagDrops.at);
          // 3. The review: accepted slabs lock flush in lime; the weak one goes hollow and its column steps
          //    down; the one sent back floats away; the overridden column steps up and its reason clips on.
          slabs
            .filter((_, i) => VERDICTS[i] === "accepted")
            .forEach((slab, j) => {
              const t = T.accept.at + j * T.accept.each;
              timeline.to(face(slab, "neutral"), { opacity: 0, duration: T.accept.duration }, t);
              timeline.to(face(slab, "lime"), { opacity: 1, duration: T.accept.duration }, t);
              timeline.to(slab, { y: 0, duration: T.accept.duration, ease: "power2.in" }, t);
            });
          timeline.to(face(slabs[WEAKEST]!, "neutral"), { opacity: 0, duration: T.weak.duration }, T.weak.at);
          timeline.to(face(slabs[WEAKEST]!, "hollow"), { opacity: 1, duration: T.weak.duration }, T.weak.at);
          timeline.to(stretches[WEAKEST]!, { scaleY: REVIEWED[WEAKEST], duration: T.weak.duration, ease: "power2.inOut" }, T.weak.at + 0.2);
          timeline.to(slabs[MORE]!, { y: px(EVIDENCE.floatY), z: px(EVIDENCE.floatZ), rotation: EVIDENCE.floatTurn, duration: T.more.duration, ease: "power1.in" }, T.more.at);
          timeline.to(face(slabs[MORE]!, "neutral"), { opacity: 0, duration: T.more.duration }, T.more.at);
          timeline.to(stretches[OVERRIDDEN]!, { scaleY: REVIEWED[OVERRIDDEN], duration: T.override.duration, ease: "power2.inOut" }, T.override.at);
          timeline.to(slip, { z: 0, duration: T.override.duration, ease: "power2.in" }, T.override.at + 0.1);
          timeline.to(faces(slip!), { opacity: 1, duration: T.override.duration / 2 }, T.override.at + 0.1);
          // 4. The plan: the other columns dim; the target outline; the ramp climbs the weakest column.
          const others = DIMENSIONS.filter((i) => i !== WEAKEST);
          const dimmed = [
            ...others.flatMap(columnFaces),
            ...others.filter((i) => VERDICTS[i] === "accepted").map((i) => face(slabs[i]!, "lime")),
            ...faces(slip!),
          ];
          timeline.to(dimmed, { opacity: DIMMED, duration: T.dim.duration }, T.dim.at);
          timeline.to(faces(target!), { opacity: 1, duration: T.target.duration }, T.target.at);
          ramps.forEach((ramp, i) => {
            const t = T.ramp.at + i * T.ramp.each;
            timeline.to(ramp, { z: 0, duration: T.ramp.duration, ease: "power2.out" }, t);
            timeline.to(faces(ramp), { opacity: 1, duration: T.ramp.duration / 2 }, t);
          });
          // 5. Midline and Endline: the weakest column reaches the target; the venture rises, leaving
          //    outlines of the earlier checkpoints; the line runs up through the weakest column of all three.
          timeline.to(dimmed, { opacity: 1, duration: T.undim.duration }, T.undim.at);
          timeline.to(stretches[WEAKEST]!, { scaleY: ENDLINE[WEAKEST], duration: T.grow.duration, ease: "power2.inOut" }, T.grow.at);
          timeline.to([...ramps.flatMap(faces), ...faces(target!)], { opacity: 0, duration: T.grow.duration }, T.grow.at);
          timeline.to(ghostFaces, { opacity: 1, duration: T.ghosts.duration }, T.ghosts.at);
          timeline.to(solid, { x: px(2 * TIER.x), z: px(2 * TIER.z * TIER_RISE), duration: T.rise.duration, ease: TURN_EASE }, T.rise.at);
          timeline.to(midline, { x: px(TIER.x), z: px(TIER.z * TIER_RISE), duration: T.rise.duration, ease: TURN_EASE }, T.rise.at);
          timeline.to(thread, { scaleY: 1, opacity: 1, duration: T.thread.duration }, T.thread.at);
          // 6. The tiers settle into the final frame; the timeline runs to the end of the closing block.
          timeline.to(solid, { z: px(2 * TIER.z), duration: T.settle.duration, ease: TURN_EASE }, T.settle.at);
          timeline.to(midline, { z: px(TIER.z), duration: T.settle.duration, ease: TURN_EASE }, T.settle.at);
          timeline.set(texts[BLOCKS - 1]!, { opacity: 1 }, TOTAL);

          // Other triggers on the page (the thread line, the climb, heading reveals) measure again with the pin in place.
          ScrollTrigger.refresh();
          // Only what the timeline animates: the places on inline styles (target, prisms) are never touched.
          const touched = [...camera, ...spin, ...solid, base!, slip!, flag!, thread!, midline!, ...texts, ...cells, ...stretches, ...slabs, ...ramps, ...all(".rp-face")];
          undo = () => {
            timeline.scrollTrigger?.kill(true);
            timeline.kill();
            gsap.set(touched, { clearProps: "all" });
            ScrollTrigger.refresh();
          };
          return;
        }

        const rises = texts.map((text) =>
          gsap.from(text, {
            y: ROADMAP_RISE.risePx,
            opacity: 0,
            duration: ROADMAP_RISE.durationS,
            ease: "power2.out",
            scrollTrigger: { trigger: text, start: "top 92%", once: true },
          }),
        );
        undo = () => {
          for (const t of rises) {
            t.scrollTrigger?.kill();
            t.kill();
          }
          gsap.set(texts, { clearProps: "transform,opacity" });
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
