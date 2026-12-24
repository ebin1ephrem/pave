/**
 * P's pose model. A pose is a full set of numbers for the rig (p-character.tsx); p-motion.ts turns
 * one into transform and opacity tweens. Units are the rig's SVG units and degrees.
 *
 * x, hop       the body's sideways shift and lift (the ground shadow follows x and shrinks with hop)
 * lean         the body's tilt about its feet; squashX / squashY its stretch about the same point
 * lookX/lookY  where the pupils sit inside the eyes (about ±6 across, ±8 up and down)
 * blink        0 open, 1 shut
 * mouth        0 closed; above 0.06 the open mouth (with the lime tongue) shows, taller as it grows
 * smile        the depth of the closed smile: 1 is the drawing's curve, below 0.5 a flat line
 * brow, browTilt   the eyebrows' lift, and their tilt (positive: inner ends down, a frown)
 * armL, armR   the arms' angles at the shoulders: 0 hangs straight down, positive turns clockwise
 */
export interface PPose {
  x: number;
  hop: number;
  lean: number;
  squashX: number;
  squashY: number;
  lookX: number;
  lookY: number;
  blink: number;
  mouth: number;
  smile: number;
  brow: number;
  browTilt: number;
  armL: number;
  armR: number;
}

export const NEUTRAL: PPose = {
  x: 0,
  hop: 0,
  lean: 0,
  squashX: 1,
  squashY: 1,
  lookX: 0,
  lookY: 0,
  blink: 0,
  mouth: 0,
  smile: 0.8,
  brow: 0,
  browTilt: 0,
  armL: 8,
  armR: -8,
};

const pose = (changes: Partial<PPose>): PPose => ({ ...NEUTRAL, ...changes });

/** The presets. Each is the neutral pose with a few numbers changed. */
export const P_POSES = {
  neutral: NEUTRAL,
  happy: pose({ smile: 1.1, brow: 3, browTilt: -4 }),
  surprised: pose({ smile: 0.2, brow: 9, mouth: 0.8 }),
  thinking: pose({ smile: 0.1, brow: 2, browTilt: 10, lookX: 6, lookY: -6 }),
  proud: pose({ smile: 1.4, brow: 5, browTilt: -8, lean: -3 }),
  wave: pose({ armR: -130, smile: 1.1, brow: 3 }),
  "point-right": pose({ armR: -95, lean: 4, lookX: 6, smile: 1 }),
  "point-up": pose({ armR: -170, lookY: -7, brow: 4, smile: 1 }),
  "lean-in": pose({ lean: 9, squashY: 0.97, smile: 1 }),
} as const satisfies Record<string, PPose>;
export type PPoseName = keyof typeof P_POSES;

/** Where the eyes look, as pupil offsets. The page tells P where to look; P never follows the pointer. */
export const P_LOOKS = {
  ahead: { x: 0, y: 0 },
  down: { x: 0, y: 6 },
  up: { x: 0, y: -7 },
  left: { x: -6, y: 0 },
  right: { x: 6, y: 0 },
  "up-left": { x: -6, y: -6 },
  "up-right": { x: 6, y: -6 },
} as const satisfies Record<string, { x: number; y: number }>;
export type PLookName = keyof typeof P_LOOKS;

/** A preset with the eyes turned to a look. */
export const posed = (name: PPoseName, look?: PLookName): PPose =>
  look ? { ...P_POSES[name], lookX: P_LOOKS[look].x, lookY: P_LOOKS[look].y } : P_POSES[name];
