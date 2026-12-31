/**
 * The shapes of the home page's footer (footer-start.tsx): its nine tiles and the profile a visitor draws.
 * No DOM. The profile is the site's own (ProfileChart, visuals.tsx): the same corners, rings and spokes.
 */

/** A cohort of nine: eight are in, the last is the visitor's place. */
export const TILES = 9;
export const FILLED = 8;

/** Six corners around (cx, cy), the first straight up, then clockwise: the profile's own order. */
const corner = (i: number, distance: number, cx: number, cy: number) => {
  const a = (Math.PI * 2 * i) / 6 - Math.PI / 2;
  return [cx + distance * Math.cos(a), cy + distance * Math.sin(a)] as const;
};
const round = (n: number) => Number(n.toFixed(2));
const points = (distances: readonly number[], cx: number, cy: number) =>
  distances.map((d, i) => corner(i, d, cx, cy).map(round).join(",")).join(" ");

/** One tile or pip: a hexagon with room for its line, in a box of these proportions. */
export const HEX = { width: 100, height: 115.47 } as const;
export const HEX_POINTS = points(Array<number>(6).fill(HEX.height / 2 - 2), HEX.width / 2, HEX.height / 2);

export const STAGES = 9;
export const PIPS = Array.from({ length: STAGES }, (_, i) => i + 1);
/** The chart's box (px in its own units) and the distance of Stage 9 from its middle. */
export const CHART = 300;
export const REACH = CHART / 2 - 44;
/** Where the names stand (in stages): a little further out than on the site's other profiles, as they are larger here. */
export const NAME = 12.3;
export const RINGS = [3, 6, 9] as const;
/** A dimension not set yet stands this far out (in stages), so that the first one set already shows as a shape. */
export const UNSET = 0.7;

/** One value for each of the six dimensions: 0 while it is not set, else its stage. */
export type Profile = readonly number[];
export const EMPTY_PROFILE: Profile = [0, 0, 0, 0, 0, 0];

/** The profile with one dimension set; anything that is not a stage changes nothing. */
export const withStage = (profile: Profile, dimension: number, stage: number): Profile =>
  PIPS.includes(stage) && dimension in profile ? profile.map((v, i) => (i === dimension ? stage : v)) : profile;

const middle = CHART / 2;
export const ringPoints = (stage: number) => points(Array<number>(6).fill((stage / STAGES) * REACH), middle, middle);
/** Where a dimension's stage is on the chart. Its name stands outside, at NAME. */
export const place = (dimension: number, stage: number) => {
  const [x, y] = corner(dimension, (stage / STAGES) * REACH, middle, middle);
  return { x: round(x), y: round(y) };
};
/** The filled shape, as a CSS polygon() of the chart's box: always six corners, so one eases into the next. */
export const fillShape = (profile: Profile) =>
  `polygon(${profile
    .map((v, i) => {
      const at = place(i, v || UNSET);
      return `${round((at.x / CHART) * 100)}% ${round((at.y / CHART) * 100)}%`;
    })
    .join(", ")})`;
