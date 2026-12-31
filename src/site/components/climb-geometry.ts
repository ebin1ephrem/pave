/**
 * Pure geometry for "The climb" (climb.tsx, src/site/motion/climb-motion.tsx): nine columns built as
 * a CSS 3D staircase, where the ball rests on each, and the views the scroll story turns between.
 * No DOM, so it can be tested on its own.
 *
 * Object space is CSS space, in design units (1 unit = the scene's width / SCENE.width):
 * x runs up the staircase (step 1 on the left), y points down, z points towards the viewer when the
 * object is not turned. The origin is the centre of the staircase's box, so it turns about its middle.
 */

export const STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** The three groups of three steps, in order. */
export const BAND_STEPS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
] as const;
export type BandIndex = 0 | 1 | 2;
export const bandOf = (step: number): BandIndex => Math.min(2, Math.floor((step - 1) / 3)) as BandIndex;

/** One step: the run along x, the rise along y, the depth along z. */
export const UNITS = { run: 64, rise: 34, depth: 112 } as const;
/** The staircase's full run and height. */
export const SPAN = STEPS.length * UNITS.run;
export const HEIGHT = STEPS.length * UNITS.rise;
/** The scene box, in units; the CSS uses the same numbers (src/index.css, "The climb"). */
export const SCENE = { width: 720, height: 680 } as const;
/** The ball's radius, in units. */
export const BALL_RADIUS = 7;

export type Point3 = { x: number; y: number; z: number };
const round = (n: number) => Math.round(n * 100) / 100;

/** The centre of a column's top face, in object space. The ball's lowest point rests here. */
export const topCentre = (step: number): Point3 => ({
  x: round((step - 0.5) * UNITS.run - SPAN / 2),
  y: round(HEIGHT / 2 - step * UNITS.rise),
  z: 0,
});

/** Group labels: above the middle column of each group, raised by LABEL_RISE, set back from the
 *  top's centre (where the ball lands) by LABEL_DEPTH, so the stem and the ball do not meet. */
export const LABEL_STEPS = [2, 5, 8] as const;
export const LABEL_RISE = 44;
export const LABEL_DEPTH = -36;
/** Where a group's label stem meets its column's top, in object space. */
export const labelFoot = (band: BandIndex): Point3 => ({ ...topCentre(LABEL_STEPS[band]), z: LABEL_DEPTH });

/** An orbit view: the azimuth turns the object about its vertical axis, the elevation tilts it towards
 *  the viewer (rotateX(-elevation) rotateY(azimuth)). Degrees. */
export interface ClimbView {
  azimuth: number;
  elevation: number;
}

/** The isometric elevation, atan(1 / sqrt 2): the angle the flat drawing used. */
export const ISO_ELEVATION = round((Math.atan(1 / Math.SQRT2) * 180) / Math.PI);

/**
 * The four views of the story. 1 is the isometric default; 2 is the side profile (azimuth 0: the
 * front faces square-on, the staircase rising left to right as a silhouette); 3 looks back down the
 * climb from the opposite corner; the final view is the default again. Turns: 45, 45 and 90 degrees.
 */
export const CLIMB_VIEWS = {
  1: { azimuth: 45, elevation: ISO_ELEVATION },
  2: { azimuth: 0, elevation: 14 },
  3: { azimuth: -45, elevation: 38 },
  final: { azimuth: 45, elevation: ISO_ELEVATION },
} as const satisfies Record<string, ClimbView>;
export type ClimbViewName = keyof typeof CLIMB_VIEWS;

/** The view a glide turns to before a group starts (groups 2 and 3), or at the end. */
export const viewForBand = (band: BandIndex | "final"): ClimbView => (band === "final" ? CLIMB_VIEWS.final : band === 1 ? CLIMB_VIEWS[2] : band === 2 ? CLIMB_VIEWS[3] : CLIMB_VIEWS[1]);

/** The view before a glide to `band` (the one it turns from). */
export const viewBefore = (band: BandIndex | "final"): ClimbView => (band === "final" ? CLIMB_VIEWS[3] : band === 2 ? CLIMB_VIEWS[2] : CLIMB_VIEWS[1]);

/** The largest angle a turn sweeps, azimuth or elevation, in degrees. */
export const turnAngle = (from: ClimbView, to: ClimbView) => Math.max(Math.abs(to.azimuth - from.azimuth), Math.abs(to.elevation - from.elevation));
