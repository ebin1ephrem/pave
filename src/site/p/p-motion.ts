import type { GsapModules } from "@/site/motion/gsap-loader";
import type { PRig } from "./p-character";
import { P_PIVOT } from "./p-character";
import { NEUTRAL, type PPose } from "./p-poses";

/**
 * Pure helpers that add P's moves to a GSAP timeline. Nothing here starts a clock: every move is a
 * tween placed on a timeline the caller owns, played once by a beat or scrubbed by the scroll.
 * Only transforms (x, y, rotation, scaleX, scaleY) and opacity are tweened.
 */
type Gsap = GsapModules["gsap"];
export type PTimeline = ReturnType<Gsap["timeline"]>;
type Vars = Record<string, number | string>;

/** Where each part turns or scales from: set once on the rig, never tweened. */
export const P_ORIGINS = {
  body: { svgOrigin: `${P_PIVOT.x} ${P_PIVOT.y}` },
  ground: { transformOrigin: "50% 50%" },
  arm: { transformOrigin: "50% 0%" }, // the shoulder: the top centre of the arm
  lid: { transformOrigin: "50% 0%" }, // a lid closes downwards from its top
  brow: { transformOrigin: "50% 50%" },
  smile: { transformOrigin: "50% 0%" }, // the curve deepens from its ends
  mouthOpen: { transformOrigin: "50% 50%" },
} as const;

/** P's timings, in seconds. Every played move (a pose change, a blink, a hop, a wave) takes 400ms
 *  at most; the walk is scrubbed by the scroll and has no clock of its own. */
export const P_TIMING = { pose: 0.3, blinkShut: 0.08, blinkOpen: 0.12, hopUp: 0.14, hopDown: 0.12, squash: 0.06, recover: 0.08, waveUp: 0.1, wave: 0.06, waveDown: 0.06 } as const;
/** The longest a played move may take, in seconds. */
export const P_PLAYED_MAX = 0.4;
/** The length of each played move, from P_TIMING (checked against P_PLAYED_MAX by the tests). */
export const playedMoves = () => ({
  pose: P_TIMING.pose,
  blink: P_TIMING.blinkShut + P_TIMING.blinkOpen,
  hop: P_TIMING.hopUp + P_TIMING.hopDown + P_TIMING.squash + P_TIMING.recover,
  wave: P_TIMING.waveUp + 4 * P_TIMING.wave + P_TIMING.waveDown,
});
export const P_EASE = "power2.out";

/** The mouth for an openness and a smile depth: open mouth, the smile curve or the flat line. */
export function mouthVars(mouth: number, smile: number): { mouthOpen: Vars; smile: Vars; flat: Vars } {
  const open = mouth > 0.06;
  const curved = !open && smile >= 0.5;
  return {
    mouthOpen: { opacity: open ? 1 : 0, scaleY: 0.35 + Math.max(0, mouth) * 1.15 },
    smile: { opacity: curved ? 1 : 0, scaleY: Math.max(0.5, smile) },
    flat: { opacity: !open && !curved ? 1 : 0 },
  };
}

/** A pose as tween targets, part by part. */
export function poseVars(p: PPose) {
  const lift = Math.min(Math.max(p.hop, 0), 60);
  return {
    body: { x: p.x, y: -p.hop, rotation: p.lean, scaleX: p.squashX, scaleY: p.squashY },
    ground: { x: p.x, scaleX: 1 - lift / 140, opacity: 1 - lift / 110 },
    armL: { rotation: p.armL },
    armR: { rotation: p.armR },
    pupils: { x: p.lookX, y: p.lookY },
    lids: { scaleY: p.blink },
    browL: { y: -p.brow, rotation: -p.browTilt },
    browR: { y: -p.brow, rotation: p.browTilt },
    ...mouthVars(p.mouth, p.smile),
  };
}
export type PPart = keyof ReturnType<typeof poseVars>;

const target = (rig: PRig, part: PPart) => rig[part];

/** Sets the origins and a pose at once (no tween): the rig's first frame. */
export function setRig(gsap: Gsap, rig: PRig, pose: PPose = NEUTRAL) {
  gsap.set(rig.body, P_ORIGINS.body);
  gsap.set(rig.ground, P_ORIGINS.ground);
  gsap.set([rig.armL, rig.armR], P_ORIGINS.arm);
  gsap.set(rig.lids, P_ORIGINS.lid);
  gsap.set([rig.browL, rig.browR], P_ORIGINS.brow);
  gsap.set(rig.smile, P_ORIGINS.smile);
  gsap.set(rig.mouthOpen, P_ORIGINS.mouthOpen);
  const vars = poseVars(pose);
  for (const part of Object.keys(vars) as PPart[]) gsap.set(target(rig, part), vars[part]);
}

/** Tweens every part to a pose, starting at `at`. */
export function addPose(tl: PTimeline, rig: PRig, pose: PPose, at: number, duration: number = P_TIMING.pose) {
  const vars = poseVars(pose);
  for (const part of Object.keys(vars) as PPart[]) tl.to(target(rig, part), { ...vars[part], duration, ease: P_EASE }, at);
  return tl;
}

/** One blink: the lids shut and open again, back to the pose's own lids. */
export function addBlink(tl: PTimeline, rig: PRig, at: number, pose: PPose = NEUTRAL) {
  tl.to(rig.lids, { scaleY: 1, duration: P_TIMING.blinkShut, ease: "power1.in" }, at);
  tl.to(rig.lids, { scaleY: pose.blink, duration: P_TIMING.blinkOpen, ease: P_EASE }, at + P_TIMING.blinkShut);
  return tl;
}

/** One hop from the pose and back to it: stretch on the way up, squash on landing, then settle. */
export function addHop(tl: PTimeline, rig: PRig, at: number, pose: PPose = NEUTRAL, height = 34) {
  const top = Math.min(pose.hop + height, 60);
  const up = at;
  const down = up + P_TIMING.hopUp;
  const land = down + P_TIMING.hopDown;
  const settle = land + P_TIMING.squash;
  tl.to(rig.body, { y: -(pose.hop + height), scaleX: 0.95, scaleY: 1.07, duration: P_TIMING.hopUp, ease: "power2.out" }, up);
  tl.to(rig.ground, { scaleX: 1 - top / 140, opacity: 1 - top / 110, duration: P_TIMING.hopUp, ease: "power2.out" }, up);
  tl.to(rig.body, { y: -pose.hop, scaleX: 1, scaleY: 1, duration: P_TIMING.hopDown, ease: "power2.in" }, down);
  tl.to(rig.ground, { ...poseVars(pose).ground, duration: P_TIMING.hopDown, ease: "power2.in" }, down);
  tl.to(rig.body, { scaleX: 1.1, scaleY: 0.86, duration: P_TIMING.squash, ease: "power1.out" }, land);
  tl.to(rig.body, { scaleX: pose.squashX, scaleY: pose.squashY, duration: P_TIMING.recover, ease: P_EASE }, settle);
  return tl;
}

/** A wave of the right arm, `times` swings, ending at the pose's arm. Finite: it never repeats. */
export function addWave(tl: PTimeline, rig: PRig, at: number, pose: PPose = NEUTRAL, times = 2) {
  let t = at;
  tl.to(rig.armR, { rotation: -150, duration: P_TIMING.waveUp, ease: P_EASE }, t);
  t += P_TIMING.waveUp;
  for (let i = 0; i < times; i++) {
    tl.to(rig.armR, { rotation: -120, duration: P_TIMING.wave, ease: "sine.inOut" }, t);
    tl.to(rig.armR, { rotation: -160, duration: P_TIMING.wave, ease: "sine.inOut" }, t + P_TIMING.wave);
    t += 2 * P_TIMING.wave;
  }
  tl.to(rig.armR, { rotation: pose.armR, duration: P_TIMING.waveDown, ease: P_EASE }, t);
  return tl;
}

/** The walk cycle's sizes, in the rig's units and degrees. */
export const P_WALK = { stride: 36, lean: 6, footLift: 8, armSwing: 22, bob: 4, shadow: 0.92 } as const;

/**
 * The walk cycle, on a scrubbed timeline between `at` and `at + duration` (scroll pixels), for a walk
 * of `dx`, `dy` screen pixels: lean into the direction, the feet lifting in turn, the arms swinging
 * against them, a small bob of the body, and the ground shadow tightening with each bob. It ends
 * standing straight with the feet down and the arms at `pose`'s angles. The caller moves P itself.
 */
export function addWalk(tl: PTimeline, rig: PRig, at: number, duration: number, dx: number, dy: number, pose: PPose = NEUTRAL) {
  const distance = Math.hypot(dx, dy);
  const steps = Math.min(16, Math.max(2, Math.round(distance / P_WALK.stride)));
  const step = duration / steps;
  const half = step / 2;
  const lean = Math.abs(dx) < 8 ? 0 : Math.sign(dx) * P_WALK.lean;
  const settle = Math.min(step, duration / 4);
  tl.to(rig.body, { rotation: lean, duration: settle, ease: "sine.out" }, at);
  for (let i = 0; i < steps; i++) {
    const t = at + i * step;
    const lifting = i % 2 === 0 ? rig.footL : rig.footR;
    const swing = i % 2 === 0 ? P_WALK.armSwing : -P_WALK.armSwing;
    tl.to(lifting, { y: -P_WALK.footLift, duration: half, ease: "sine.out" }, t);
    tl.to(lifting, { y: 0, duration: half, ease: "sine.in" }, t + half);
    tl.to(rig.armL, { rotation: NEUTRAL.armL - swing, duration: step, ease: "sine.inOut" }, t);
    tl.to(rig.armR, { rotation: NEUTRAL.armR - swing, duration: step, ease: "sine.inOut" }, t);
    tl.to(rig.body, { y: -P_WALK.bob, scaleY: 1.02, duration: half, ease: "sine.out" }, t);
    tl.to(rig.body, { y: 0, scaleY: 1, duration: half, ease: "sine.in" }, t + half);
    tl.to(rig.ground, { scaleX: P_WALK.shadow, duration: half, ease: "sine.out" }, t);
    tl.to(rig.ground, { scaleX: 1, duration: half, ease: "sine.in" }, t + half);
  }
  const end = at + duration;
  tl.to(rig.body, { rotation: pose.lean, duration: settle, ease: "sine.in" }, end - settle);
  tl.to(rig.armL, { rotation: pose.armL, duration: settle, ease: "sine.in" }, end - settle);
  tl.to(rig.armR, { rotation: pose.armR, duration: settle, ease: "sine.in" }, end - settle);
  return tl;
}

/**
 * Talking: for each word of a line, where along [0, 1] the mouth opens and closes, and how far.
 * Longer words open wider; the mouth is closed between words and at the end.
 */
export function talkShape(line: string): { open: number; close: number; amount: number }[] {
  const words = line.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, "").length));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let at = 0;
  return words.map((word, i) => {
    const span = weights[i]! / total;
    const vowels = (word.match(/[aeiouy]/gi) ?? []).length;
    const shape = { open: at, close: at + span * 0.6, amount: Math.min(0.9, 0.35 + 0.12 * vowels) };
    at += span;
    return shape;
  });
}

/**
 * Adds the mouth moving through a line between `at` and `at + duration`. Meant for a scrubbed
 * timeline, so the mouth moves only while the page is scrolled through the beat. It ends on the
 * pose's own mouth.
 */
export function addTalk(tl: PTimeline, rig: PRig, line: string, at: number, duration: number, pose: PPose = NEUTRAL) {
  const rest = mouthVars(pose.mouth, pose.smile);
  const set = (vars: ReturnType<typeof mouthVars>, when: number, length: number) => {
    tl.to(rig.mouthOpen, { ...vars.mouthOpen, duration: length, ease: "none" }, when);
    tl.to(rig.smile, { ...vars.smile, duration: length, ease: "none" }, when);
    tl.to(rig.flat, { ...vars.flat, duration: length, ease: "none" }, when);
  };
  // No set at the start: a scrubbed timeline renders its start when it is created, and that must not
  // change the mouth of whatever beat is showing.
  for (const word of talkShape(line)) {
    const open = at + word.open * duration;
    const close = at + word.close * duration;
    const step = Math.min(0.08 * duration, (close - open) / 2);
    set(mouthVars(word.amount, pose.smile), open, step);
    set(rest, close - step, step);
  }
  set(rest, at + duration, 0);
  return tl;
}

/** One beat of a story timeline: a pose from `at` for `duration`, and optionally a line said in it. */
export interface PStoryBeat {
  at: number;
  duration: number;
  pose: PPose;
  say?: string;
}

/**
 * A story on one timeline (usually scrubbed by a section): each beat blinks, moves to its pose, and
 * says its line across the rest of its time.
 */
export function addStory(tl: PTimeline, rig: PRig, beats: readonly PStoryBeat[]) {
  for (const beat of beats) {
    addBlink(tl, rig, beat.at, beat.pose);
    addPose(tl, rig, beat.pose, beat.at, Math.min(P_TIMING.pose, beat.duration));
    if (beat.say) {
      const start = beat.at + Math.min(P_TIMING.pose, beat.duration / 3);
      addTalk(tl, rig, beat.say, start, beat.at + beat.duration - start, beat.pose);
    }
  }
  return tl;
}
