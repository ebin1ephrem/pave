import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BLOCKS,
  BOX,
  CAMERA,
  CELLS,
  CAP_Z,
  CELL_ARRIVE,
  CELL_RISE,
  CELL_SCALE,
  DIMENSIONS,
  ENDLINE,
  EVIDENCE,
  FLAG,
  MORE,
  NOTCH,
  POSES,
  PROFILE,
  RAMP_DROP,
  ROADMAP_LIME_CAPS_STAY,
  SEED,
  SLAB,
  SLIP,
  STORY,
  TAG,
  TIER,
  TIER_RISE,
  TIMES,
  TOTAL,
  VERDICTS,
  WEAKEST,
  BILLS,
  arrivalOf,
  billRisen,
  billScale,
  RISE_HOLD,
  columnAt,
  dimensionOf,
  fadeInto,
  heightTweens,
  riseTweens,
  topTweens,
  revealAt,
  slotOf,
  stepStart,
  type Bill,
  type Camera,
  type Rise,
} from "@/site/components/roadmap-geometry";
import { CLIMB_WIDE_QUERY, DIMMED, climbMode, type ClimbMode } from "./climb-motion";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/**
 * Scroll motion for "The roadmap" (src/site/components/roadmap.tsx): the venture profile as a 3D model,
 * acting out each step while its text shows in the side margin, then flattening into the profile chart.
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the climb's query): the stage, the window less the
 *   header, pins for twelve extra screens of scrolling, and one timeline is scrubbed to it. Each block of
 *   the story has STEP units: the last block's text fades out, the camera moves to the block's own pose
 *   (pan, dolly, tilt, yaw, all sine.inOut), and the next block's text fades in on the other side. The
 *   model, by block:
 *   1. the cohort rises out of the ground into a honeycomb strictly in order, one at a time: the centre,
 *      then cells 1 to 6 clockwise, each with its number and its invitation (a lime hexagon);
 *   2. the centre one grows into the venture; the six numbered cells travel to its corners in the
 *      framework's order, each invitation growing over its cell's top, and become the six towers capped
 *      in lime; each number above its tower fades out and the dimension's name fades in; an evidence
 *      slab slides in and clips to each; a bookmark flag drops on the base;
 *   3. the caps ease to the towers' own tone (ROADMAP_LIME_CAPS_STAY keeps them lime); accepted slabs
 *      turn lime and lock flush; the weak one turns hollow and its tower steps down a notch; the one sent
 *      back for more peels off and floats away; one tower steps up a notch and a ruled slip (the written
 *      reason) clips to its side;
 *   4. the other towers dim; a dashed target outline appears on the weakest tower and a lime three-step
 *      ramp climbs it;
 *   5. the weakest tower grows to the target; the flag, the slip and the dashed slab go; the venture
 *      rises to the Endline, leaving the Benchmark and Midline as outlined floors, each tier named over
 *      its plate's back edge; a lime line rises through the weakest tower of all three;
 *   6. the tiers settle (the final frame, which is the CSS itself) and a lime dot marks the line on each;
 *   then the profile: the marks go, the venture comes back down, the camera turns to look straight down,
 *   the towers sink into the base and the chart takes over from the flat hexagon; each dimension's name
 *   and question show in turn beside the chart, each held for about a screen, as its corner of the chart
 *   lights and its name there turns ink; the profile's own block ends it.
 *   The names are billboards: every camera move turns them back by as much and scales each to keep its
 *   size on screen, so they face the viewer at a steady size.
 *   The extra scroll is reserved by the section itself and ScrollTrigger pins with pinSpacing off, as
 *   the climb does, so nothing jumps.
 * - "rise" (touch, coarse pointer or small screen, motion allowed): the plain list under a small final
 *   frame, the profile below. Each block fades and rises once as it comes into view, in 350 ms.
 * - "static" (reduced motion, or GSAP failed to load): the final frame with all the text, in two
 *   columns on wide screens and as the plain list on small ones, the profile below.
 *
 * Only transform and opacity are animated: heights change by stretching, shapes by cross-fading faces.
 * Opacity is only ever set on faces, text and the chart, never on an element with 3D children. Nothing
 * loops and nothing moves on its own: the pin is scrubbed, the rise plays once. Everything is killed and
 * reverted on unmount and on a mode change.
 */

export type RoadmapMode = ClimbMode;
export type RoadmapLayout = "pin" | "columns" | "list";
export const ROADMAP_RESERVE_ATTR = "data-roadmap-reserve";
/** The climb's query: wide enough for the margins, and tall enough for the pinned stage to fit. */
export const ROADMAP_WIDE_QUERY = CLIMB_WIDE_QUERY;
/** Where the pinned stage's top sits: below the floating site header (--roadmap-top in the CSS). */
export const ROADMAP_TOP = 80;
/** The extra scroll the pin plays over, in screens (the section's reserve is h-[1200vh]). */
export const PIN_SCREENS = 12;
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
          // The three layers move as one: three cameras, three spins, three venture groups, two Midlines.
          const camera = all('[data-rp="camera"]');
          const spin = all('[data-rp="spin"]');
          const solid = all('[data-rp="solid"]');
          const midline = all("[data-rp-midline]");
          const base = one('[data-rp="base"]');
          const slip = one('[data-rp="slip"]');
          const flag = one('[data-rp="flag"]');
          const target = one('[data-rp="target"]');
          const thread = one('[data-rp="thread"]');
          const ground = one(".rp-ground");
          const chart = one("[data-roadmap-chart]");
          const parts = [object, base, slip, flag, target, thread, ground, chart];
          const byIndex = (name: string) => all(`[data-${name}]`).sort((a, b) => Number(a.getAttribute(`data-${name}`)) - Number(b.getAttribute(`data-${name}`)));
          const cells = byIndex("rp-cell");
          const tags = byIndex("rp-tag");
          const stretches = byIndex("rp-stretch");
          const slabs = byIndex("rp-slab");
          const ramps = byIndex("rp-ramp");
          const labels = byIndex("rp-label");
          const notes = byIndex("rp-note");
          const dots = byIndex("rp-dot");
          const caps = byIndex("rp-cap");
          const vertices = byIndex("roadmap-vertex");
          const chartNames = all(".roadmap-chart-names text");
          const bills = all(".rp-bill");
          if (
            !space ||
            parts.some((p) => !p) ||
            camera.length !== 3 ||
            spin.length !== 3 ||
            solid.length !== 3 ||
            midline.length !== 2 ||
            texts.length !== BLOCKS ||
            cells.length !== 6 ||
            tags.length !== 7 ||
            caps.length !== 6 ||
            chartNames.length !== 6 ||
            stretches.length !== 6 ||
            slabs.length !== 6 ||
            ramps.length !== 3 ||
            labels.length !== 6 ||
            notes.length !== 3 ||
            dots.length !== 3 ||
            vertices.length !== 6 ||
            bills.length !== BILLS.length ||
            bills.some((b) => !(BILLS as readonly string[]).includes(b.dataset.rpBill ?? ""))
          )
            return;
          const faces = (root: HTMLElement) => all(".rp-face", root);
          const face = (slab: HTMLElement, name: string) => one(`[data-rp-face="${name}"]`, slab)!;
          /** A tower's faces, without its lime cap. */
          const columnFaces = (i: number) => all(`[data-rp-column="${i}"] .rp-face:not([data-rp-cap])`);
          const ghostFaces = all("[data-rp-ghost] .rp-face");
          /** Units to px, read again on every refresh (invalidateOnRefresh), so a resize keeps the model in proportion. */
          const px = (units: number) => () => units * Math.min(object!.clientWidth / BOX.width, object!.clientHeight / BOX.height);
          /** A name's rise, in the billboard's px, read again on every refresh too (negative is up). */
          const rise = (r: Rise) => () => -(r.units * px(1)() + r.px);
          const pose = (c: Camera) => ({ x: px(c.x), y: px(c.y), z: px(c.z), rotationX: c.tilt });
          /** The billboards turn back by the camera's yaw and tilt, and each takes its scale for the pose (so it
           *  keeps its size on screen). */
          const facing = (c: Camera, at: number) => ({
            rotation: -c.yaw,
            rotationX: -c.tilt,
            scale: (_: number, bill: HTMLElement) => billScale(bill.dataset.rpBill as Bill, at),
          });
          /** In step 5's hold, their scale for the risen venture. */
          const risen = { scale: (_: number, bill: HTMLElement) => billRisen(bill.dataset.rpBill as Bill) };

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

          // The start: block 1's pose and text; the numbered cohort below the ground; nothing of the venture yet.
          timeline.set(camera, pose(POSES[0]!), 0);
          timeline.set(spin, { rotation: POSES[0]!.yaw }, 0);
          timeline.set(bills, facing(POSES[0]!, 0), 0);
          texts.forEach((text, i) => timeline.set(text, { opacity: i === 0 ? 1 : 0, y: i === 0 ? 0 : TEXT_SHIFT }, 0));
          timeline.set([...cells, base], { x: 0, y: 0, z: px(-CELL_RISE), scale: 1 }, 0);
          timeline.set(base, { scale: CELL_SCALE }, 0);
          timeline.set([...cells.flatMap(faces), ...faces(base!)], { opacity: 0 }, 0);
          // Each invitation over its cell (the timeline places them: they lie on the layer over the floor).
          tags.forEach((tag, i) => timeline.set(tag, { x: px(CELLS[i]!.x), y: px(CELLS[i]!.y), z: px(SLAB + TAG.lift + TAG.drop), opacity: 0 }, 0));
          timeline.set(caps, { opacity: 0 }, 0);
          timeline.set(stretches, { scaleY: SEED }, 0);
          timeline.set(DIMENSIONS.flatMap(columnFaces), { opacity: 0 }, 0);
          labels.forEach((label, i) => timeline.set(label, { z: px((SEED - ENDLINE[i]!) * NOTCH) }, 0));
          // Each tower's number and name stand their rise above the anchor (NAME_GAP on screen over the top).
          labels.forEach((label, i) => timeline.set(all(".rp-mark", label), { y: rise(riseTweens(i).from) }, 0));
          timeline.set(bills.flatMap(faces), { opacity: 0 }, 0);
          timeline.set(slabs, { x: 0, y: px(EVIDENCE.slide), z: 0, rotation: 0 }, 0);
          timeline.set(slabs.flatMap(faces), { opacity: 0 }, 0);
          timeline.set(flag, { z: px(FLAG.drop) }, 0);
          timeline.set(slip, { z: px(SLIP.drop) }, 0);
          timeline.set(ramps, { z: px(RAMP_DROP) }, 0);
          timeline.set([...faces(flag!), ...faces(slip!), ...faces(target!), ...ramps.flatMap(faces), ...ghostFaces], { opacity: 0 }, 0);
          timeline.set([...solid, ...midline], { x: 0, z: 0 }, 0);
          timeline.set(thread, { scaleY: 0, opacity: 0 }, 0);
          timeline.set([chart, ...vertices, ...chartNames], { opacity: 0 }, 0);

          // Each next block of the story: the camera moves (the billboards turn back with it). In step 5's hold
          // the billboards ease to their size for the risen venture, so they keep their size on screen.
          timeline.to(bills, { ...risen, duration: RISE_HOLD.to - RISE_HOLD.from, ease: TURN_EASE }, RISE_HOLD.from);
          for (let block = 2; block <= STORY; block++) {
            const next = POSES[block - 1]!;
            const move = { duration: CAMERA.lead + CAMERA.tail, ease: TURN_EASE };
            timeline.to(camera, { ...pose(next), ...move }, stepStart(block) - CAMERA.lead);
            timeline.to(spin, { rotation: next.yaw, ...move }, stepStart(block) - CAMERA.lead);
            timeline.to(bills, { ...facing(next, block - 1), ...move }, stepStart(block) - CAMERA.lead);
          }
          // Every next block: the last text fades out, then the next fades in.
          for (let block = 2; block <= BLOCKS; block++) {
            const into = fadeInto(block);
            timeline.to(texts[block - 2]!, { opacity: 0, y: -TEXT_SHIFT, duration: into.duration }, stepStart(block) - into.out);
            timeline.to(texts[block - 1]!, { opacity: 1, y: 0, duration: into.duration }, stepStart(block) + into.in);
          }

          // 1. The cohort rises out of the ground strictly in order, one at a time: the centre, then cells 1 to 6
          //    clockwise, each with its number; each cell's invitation lands within its own slot.
          [base!, ...cells].forEach((cell, n) => {
            const t = revealAt(n === 0 ? 0 : slotOf(n - 1));
            timeline.to(cell, { z: 0, duration: T.cellsRise.duration, ease: "power2.out" }, t);
            timeline.to(faces(cell), { opacity: 1, duration: T.cellsRise.duration / 2 }, t);
            timeline.to(tags[n]!, { z: px(SLAB + TAG.lift), opacity: 1, duration: T.tagsLand.duration, ease: "power2.in" }, t + T.tagsLand.after);
          });
          // 2. The centre grows into the venture (its invitation goes); each numbered cell travels to a corner
          //    with its invitation and shrinks around it, and becomes a tower whose lime cap that invitation is.
          timeline.to(tags[0]!, { opacity: 0, duration: T.centreTagOut.duration }, T.centreTagOut.at);
          timeline.to(base, { scale: 1, duration: T.baseGrows.duration, ease: TURN_EASE }, T.baseGrows.at);
          cells.forEach((cell, j) => {
            const from = CELLS[j + 1]!;
            const to = columnAt(j);
            // One tween moves and shrinks it onto the base's corner, in the framework's order.
            const t = T.cellsTravel.at + dimensionOf(j) * T.cellsTravel.each;
            const d = T.cellsTravel.duration;
            timeline.to(cell, { x: px(to.x - from.x), y: px(to.y - from.y), z: px(SLAB), scale: CELL_ARRIVE, duration: d, ease: "power2.inOut" }, t);
            timeline.to(tags[j + 1]!, { x: px(to.x), y: px(to.y), z: px(CAP_Z), duration: d, ease: "power2.inOut" }, t);
            // Arrived, it is the tower's first notch: the same prism, now drawn by the tower's faces, capped in lime.
            timeline.to([...faces(cell), tags[j + 1]!], { opacity: 0, duration: 0.05 }, arrivalOf(j));
            timeline.to([...columnFaces(j), caps[j]!], { opacity: 1, duration: 0.05 }, arrivalOf(j));
          });
          // The caps ease to the towers' own top tone as the review starts (lime will mean accepted evidence).
          if (!ROADMAP_LIME_CAPS_STAY) timeline.to(caps, { opacity: 0, duration: T.capsNeutral.duration }, T.capsNeutral.at);
          // Every height a tower takes (growing, the review, the plan, the collapse); its name rides on top.
          DIMENSIONS.forEach((i) => {
            for (const w of heightTweens(i)) timeline.to(stretches[i]!, { scaleY: w.to, duration: w.duration, ease: w.ease }, w.at);
            // Its label rides on its top (the weakest's on its target in step 4), and keeps its gap over it
            // on screen through every camera move.
            for (const w of topTweens(i)) timeline.to(labels[i]!, { z: px((w.to - ENDLINE[i]!) * NOTCH), duration: w.duration, ease: w.ease }, w.at);
            for (const w of riseTweens(i).tweens) timeline.to(all(".rp-mark", labels[i]!), { y: rise(w.to), duration: w.duration, ease: w.ease }, w.at);
            // The number shows above the new tower; it fades out completely, and only then the name fades in.
            const number = one(".rp-number", labels[i]!)!;
            const name = one(".rp-name", labels[i]!)!;
            const swap = arrivalOf(i) + T.labelName.delay;
            timeline.to(number, { opacity: 1, duration: T.labelNumber.duration }, arrivalOf(i));
            timeline.to(number, { opacity: 0, duration: T.labelName.duration }, swap);
            timeline.to(name, { opacity: 1, duration: T.labelName.duration }, swap + T.labelName.duration);
            // In step 5 the names fade as the tiers' names arrive, and stay hidden to the end.
            timeline.to(name, { opacity: 0, duration: T.namesOut.duration }, T.namesOut.at);
          });
          slabs.forEach((slab, i) => {
            const t = T.slabsClip.at + i * T.slabsClip.each;
            timeline.to(slab, { y: px(EVIDENCE.gap), duration: T.slabsClip.duration, ease: "power2.out" }, t);
            timeline.to(face(slab, "neutral"), { opacity: 1, duration: T.slabsClip.duration / 2 }, t);
          });
          timeline.to(flag, { z: 0, duration: T.flagDrops.duration, ease: "power2.in" }, T.flagDrops.at);
          timeline.to(faces(flag!), { opacity: 1, duration: T.flagDrops.duration / 2 }, T.flagDrops.at);
          // 3. The review: accepted slabs lock flush in lime; the weak one goes hollow (its tower steps
          //    down, above); the one sent back floats away; the overridden tower's reason clips to its side.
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
          timeline.to(slabs[MORE]!, { y: px(EVIDENCE.floatY), z: px(EVIDENCE.floatZ), rotation: EVIDENCE.floatTurn, duration: T.more.duration, ease: "power1.in" }, T.more.at);
          timeline.to(face(slabs[MORE]!, "neutral"), { opacity: 0, duration: T.more.duration }, T.more.at);
          timeline.to(slip, { z: 0, duration: T.override.duration, ease: "power2.in" }, T.override.at + 0.1);
          timeline.to(faces(slip!), { opacity: 1, duration: T.override.duration / 2 }, T.override.at + 0.1);
          // 4. The plan: the other towers dim; the target outline; the ramp climbs the weakest tower.
          const others = DIMENSIONS.filter((i) => i !== WEAKEST);
          const dimmed = [
            ...others.flatMap(columnFaces),
            ...others.filter((i) => VERDICTS[i] === "accepted").map((i) => face(slabs[i]!, "lime")),
            ...(ROADMAP_LIME_CAPS_STAY ? others.map((i) => caps[i]!) : []),
          ];
          timeline.to([...dimmed, ...faces(slip!)], { opacity: DIMMED, duration: T.dim.duration }, T.dim.at);
          timeline.to(faces(target!), { opacity: 1, duration: T.target.duration }, T.target.at);
          ramps.forEach((ramp, i) => {
            const t = T.ramp.at + i * T.ramp.each;
            timeline.to(ramp, { z: 0, duration: T.ramp.duration, ease: "power2.out" }, t);
            timeline.to(faces(ramp), { opacity: 1, duration: T.ramp.duration / 2 }, t);
          });
          // 5. Midline and Endline: the weakest tower reaches the target (above); the venture rises, leaving
          //    outlines of the earlier checkpoints, each named as it appears; the line runs up through all three.
          timeline.to(dimmed, { opacity: 1, duration: T.undim.duration }, T.undim.at);
          // The Endline keeps only its plate, towers, accepted slabs and names: the flag, the slip and the dashed slab go.
          timeline.to([...faces(flag!), ...faces(slip!), face(slabs[WEAKEST]!, "hollow")], { opacity: 0, duration: T.tidy.duration }, T.tidy.at);
          timeline.to([...ramps.flatMap(faces), ...faces(target!)], { opacity: 0, duration: T.grow.duration }, T.grow.at);
          timeline.to(ghostFaces, { opacity: 1, duration: T.ghosts.duration }, T.ghosts.at);
          timeline.to(solid, { x: px(2 * TIER.x), z: px(2 * TIER.z * TIER_RISE), duration: T.rise.duration, ease: TURN_EASE }, T.rise.at);
          timeline.to(midline, { x: px(TIER.x), z: px(TIER.z * TIER_RISE), duration: T.rise.duration, ease: TURN_EASE }, T.rise.at);
          timeline.to(thread, { scaleY: 1, opacity: 1, duration: T.thread.duration }, T.thread.at);
          notes.forEach((note, k) => timeline.to(faces(note), { opacity: 1, duration: T.notes[k]!.duration }, T.notes[k]!.at));
          // 6. The tiers settle into the final frame; a dot marks where the line meets each tier.
          timeline.to(solid, { z: px(2 * TIER.z), duration: T.settle.duration, ease: TURN_EASE }, T.settle.at);
          timeline.to(midline, { z: px(TIER.z), duration: T.settle.duration, ease: TURN_EASE }, T.settle.at);
          timeline.to(dots.flatMap(faces), { opacity: 1, duration: T.dots.duration }, T.dots.at);
          // The profile: the marks and the details go; the venture comes back down as the camera turns to
          // look straight down; the towers sink into the base (above); the chart takes over from its top.
          const marks = [...labels.flatMap(faces), ...notes.flatMap(faces), ...dots.flatMap(faces), ...ghostFaces, thread!];
          const details = [...slabs.flatMap(faces), ...faces(slip!), ...faces(flag!)];
          timeline.to([...marks, ...details], { opacity: 0, duration: T.annotationsOut.duration }, T.annotationsOut.at);
          timeline.to(solid, { x: 0, z: 0, duration: T.back.duration, ease: TURN_EASE }, T.back.at);
          timeline.to(midline, { x: 0, z: 0, duration: T.back.duration, ease: TURN_EASE }, T.back.at);
          timeline.to(camera, { ...pose(PROFILE), duration: T.flatten.duration, ease: TURN_EASE }, T.flatten.at);
          timeline.to(bills, { ...facing(PROFILE, STORY - 1), duration: T.flatten.duration, ease: TURN_EASE }, T.flatten.at);
          timeline.to([...DIMENSIONS.flatMap(columnFaces), ...caps], { opacity: 0, duration: 0.3 }, T.collapse.at + T.collapse.duration - 0.3);
          timeline.to(chart, { opacity: 1, duration: T.chartIn.duration }, T.chartIn.at);
          timeline.to([...faces(base!), ground], { opacity: 0, duration: T.baseOut.duration }, T.baseOut.at);
          // Each dimension's corner of the chart lights, and its name there turns ink, while its block shows.
          vertices.forEach((vertex, d) => {
            const block = STORY + 1 + d;
            const [into, next] = [fadeInto(block), fadeInto(block + 1)];
            timeline.to([vertex, chartNames[d]!], { opacity: 1, duration: into.duration }, stepStart(block) + into.in);
            timeline.to([vertex, chartNames[d]!], { opacity: 0, duration: next.duration }, stepStart(block + 1) - next.out);
          });
          timeline.set(texts[BLOCKS - 1]!, { opacity: 1 }, TOTAL);

          // Other triggers on the page (the thread line, the climb, heading reveals) measure again with the pin in place.
          ScrollTrigger.refresh();
          // Only what the timeline animates: the places on inline styles (target, prisms) are never touched.
          const touched = [
            ...camera,
            ...spin,
            ...solid,
            ...midline,
            base!,
            slip!,
            flag!,
            thread!,
            ground!,
            chart!,
            ...texts,
            ...cells,
            ...stretches,
            ...slabs,
            ...ramps,
            ...labels,
            ...bills,
            ...vertices,
            ...chartNames,
            ...all(".rp-face"),
          ];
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
