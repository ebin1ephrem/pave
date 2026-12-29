/** The numbers of the Framework page's prism (dimension-prism.tsx, prism-motion.tsx). Pure, no DOM. */

/** Corner to centre and height, in units of the scene (page-scenes.css sets the unit); `off` lifts the names clear
 *  of the sides they stand on. */
export const PRISM = { r: 170, h: 150, off: 0.8 } as const;
export const FACES = [0, 1, 2, 3, 4, 5] as const;
/** One text after another turns it by one side. */
export const STEP = 60;

/** The side of the prism a dimension's name is on. Side k faces 60k degrees round to the viewer's left, so
 *  counting down brings the next name in from the right. */
export const sideOf = (dimension: number) => (6 - dimension) % 6;
/** How far the prism is turned (degrees) with that dimension in front. */
export const turnFor = (dimension: number) => STEP * dimension;
/** The direction a dimension's name faces at a turn: 0 is straight at the viewer. */
export const facingAt = (dimension: number, turn: number) => (((sideOf(dimension) * STEP + turn) % 360) + 360) % 360;
