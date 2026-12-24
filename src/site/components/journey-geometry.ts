/**
 * Pure geometry for "The journey" (journey.tsx, src/site/motion/journey-motion.tsx): a road on the
 * ground, five waypoint cards and three gates standing beside it, a ball that rolls along it, and the
 * camera views the scroll story moves between. No DOM, so it can be tested on its own.
 *
 * World space is CSS space, in design units (1 unit = the scene's width / SCENE.width): x runs to
 * the right, y points down (the ground is y = 0, so anything standing on it has negative y), z points
 * towards the viewer. The camera looks down at the ground at PITCH degrees, turned by a yaw, from
 * PERSPECTIVE units away, at a target point that the world is moved by (the dolly).
 *
 * The road is a Z: a far stretch, left to right, past waypoints 1 to 4; a diagonal back across the
 * ground; and a near stretch, left to right, through the three gates to waypoint 5. Cards and gates
 * stand just behind the road (OFFSET further away), so the road and the ball pass in front of their
 * feet, never over their text. Cards and gates are billboards: turned back by the camera's turn, so
 * they always face the viewer squarely.
 */

/** The scene box, in units; the CSS uses the same numbers (src/index.css, "The journey"). */
export const SCENE = { width: 1200, height: 640 } as const;
/** The viewer's distance from the scene's plane, in units (CSS perspective: 200cqw of the scene). */
export const PERSPECTIVE = 3000;
/** How far the camera looks down at the ground, in degrees (CSS: rotateX(-52deg)). */
export const PITCH = 52;

/** The two stretches of road, as z on the ground, and where the road starts, turns and ends (x). */
export const ROAD = { far: -170, near: 210, left: -560, right: 560 } as const;
/** How far behind the road's centre line a card or gate stands. */
export const OFFSET = 44;
/** The road's width, in units. */
export const ROAD_WIDTH = 56;

/** Card and gate width (units), and the text sizes the CSS uses. */
export const CARD = { width: 256, padding: 16, chip: 32, gap: 10, title: 20, titleLeading: 1.2, body: 18.5, bodyLeading: 1.45 } as const;
/** Gates: the posts under each plaque, and the gap above the plaque's text. */
export const GATE = { width: 256, posts: 22 } as const;
/** The gates' caption: a one-line plate standing on the near edge of the far stretch, its left edge
 *  over the first gate's, so it sits between the two rows above the gates it names. */
export const CAPTION = { left: -576, z: -164, font: 17, height: 30 } as const;

/** Where each waypoint stands: its x and its stretch. Four on the far stretch, the fifth on the near. */
export const STOP_X = [-420, -140, 140, 420, 420] as const;
export const STOP_ROW = ["far", "far", "far", "far", "near"] as const;
/** The three gates, on the near stretch before waypoint 5. */
export const GATE_X = [-420, -140, 140] as const;

export type Point3 = { x: number; y: number; z: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
const round = (n: number) => Math.round(n * 100) / 100;

/** The road's centre line under a waypoint (where the ball stops) and the foot of its card. */
export const stopRoad = (stop: number): Point3 => ({ x: STOP_X[stop - 1]!, y: 0, z: ROAD[STOP_ROW[stop - 1]!] });
export const stopFoot = (stop: number): Point3 => ({ ...stopRoad(stop), z: stopRoad(stop).z - OFFSET });
export const gateRoad = (gate: number): Point3 => ({ x: GATE_X[gate - 1]!, y: 0, z: ROAD.near });
export const gateFoot = (gate: number): Point3 => ({ ...gateRoad(gate), z: ROAD.near - OFFSET });

/** The road's corners, in order: start, the far turn, the near turn, the end. */
export const ROAD_POINTS: readonly Point3[] = [
  { x: ROAD.left, y: 0, z: ROAD.far },
  { x: ROAD.right, y: 0, z: ROAD.far },
  { x: ROAD.left, y: 0, z: ROAD.near },
  { x: ROAD.right, y: 0, z: ROAD.near },
];

/** One straight piece of road: its middle, length and turn about the vertical (degrees, CSS rotateY). */
export function roadSegment(from: Point3, to: Point3) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return {
    x: round((from.x + to.x) / 2),
    z: round((from.z + to.z) / 2),
    length: round(Math.hypot(dx, dz)),
    // rotateY(θ) turns +x towards -z for positive θ, so a piece running from left-near to right-far
    // turns positive. A strip looks the same either way round, so the turn is kept within ±90 degrees.
    turn: round(((((Math.atan2(-dz, dx) * 180) / Math.PI + 270) % 180) - 90)),
  };
}
export const ROAD_SEGMENTS = [0, 1, 2].map((i) => roadSegment(ROAD_POINTS[i]!, ROAD_POINTS[i + 1]!));
/** Each piece is drawn ROAD_WIDTH longer than its run, so the pieces overlap at the corners. */

/** A camera view: the yaw (degrees, rotateY) and the point it looks at (the dolly moves the world by minus it). */
export interface JourneyView {
  yaw: number;
  tx: number;
  tz: number;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Where a world point lands on the scene's plane (units from the scene's centre) and its scale. */
export function project(p: Point3, view: JourneyView): { x: number; y: number; scale: number } {
  let x = p.x - view.tx;
  let y = p.y;
  let z = p.z - view.tz;
  const cy = Math.cos(rad(view.yaw));
  const sy = Math.sin(rad(view.yaw));
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  const a = rad(PITCH);
  [y, z] = [y * Math.cos(a) + z * Math.sin(a), -y * Math.sin(a) + z * Math.cos(a)];
  const scale = PERSPECTIVE / (PERSPECTIVE - z);
  return { x: x * scale, y: y * scale, scale };
}

/** The box a billboard of `width` x `height` units covers, standing on `foot` (its bottom centre, or
 *  with `fromLeft` its bottom left corner) and raised by `lift`. */
export function billboard(foot: Point3, width: number, height: number, view: JourneyView, lift = 0, fromLeft = false): Rect & { scale: number } {
  const f = project(foot, view);
  const w = width * f.scale;
  const left = fromLeft ? f.x : f.x - w / 2;
  const bottom = f.y - lift * f.scale;
  return { left, right: left + w, top: bottom - height * f.scale, bottom, scale: f.scale };
}
export const captionFoot = (): Point3 => ({ x: CAPTION.left, y: 0, z: CAPTION.z });

/** The scene's own box, centred on the origin. */
export const FRAME: Rect = { left: -SCENE.width / 2, top: -SCENE.height / 2, right: SCENE.width / 2, bottom: SCENE.height / 2 };
export const inside = (r: Rect, frame: Rect = FRAME) => r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom;
export const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The ball: its radius, and how high it hops at a waypoint (units). */
export const BALL_RADIUS = 8;
export const HOP_HEIGHT = 16;
/** How far a reached card lifts (units). */
export const LIFT = 12;

/**
 * The views. While the ball is on the far stretch the camera looks a little further away (tz), so
 * the far stretch sits nearer the middle of the frame and the empty near stretch below it; it follows
 * the ball a little sideways (tx) and sways between waypoints (yaw: at most 8 degrees per stretch
 * between waypoints, eased). On the way to waypoint 5 it moves back to the final view, which frames
 * everything, and the static page shows.
 */
export const FOLLOW = 0.03;
export const FINAL_TZ = -150;
export const FAR_TZ = -330;
export const STOP_YAW = [3, -3, 3, -3, 2] as const;
export const FINAL_VIEW: JourneyView = { yaw: 0, tx: 0, tz: FINAL_TZ };
export const viewAtStop = (stop: number): JourneyView => ({
  yaw: STOP_YAW[stop - 1]!,
  tx: round(STOP_X[stop - 1]! * FOLLOW),
  tz: STOP_ROW[stop - 1] === "far" ? FAR_TZ : FINAL_TZ,
});

/** The ball's way from one waypoint to the next, as road points (the corners in between included). */
export function legPoints(stop: number): Point3[] {
  const from = stopRoad(stop);
  const to = stopRoad(stop + 1);
  if (STOP_ROW[stop - 1] === STOP_ROW[stop]) return [from, to];
  return [from, ROAD_POINTS[1]!, ROAD_POINTS[2]!, to];
}
export const pathLength = (points: Point3[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z), 0);

/** Timeline units. Rolling: ROLL units per 300 units of road. A hop at each waypoint. */
export const JOURNEY_TIMING = { roll: 1.2, up: 0.3, down: 0.3, squash: 0.1, reveal: 0.5, gate: 0.5, dim: 0.4, final: 2.5 } as const;
export const HOP = JOURNEY_TIMING.up + JOURNEY_TIMING.down + 2 * JOURNEY_TIMING.squash;

export type JourneyBeat =
  | { kind: "roll"; stop: number; at: number; duration: number; points: Point3[]; times: number[] }
  | { kind: "hop"; stop: number; at: number }
  | { kind: "gate"; gate: number; at: number }
  | { kind: "final"; at: number; duration: number };

/** The story: hop-free start at waypoint 1, then for each next waypoint a roll and a hop; the gates
 *  rise as the ball nears each on the near stretch; then the pull back to the final view. */
export function journeySchedule(): { beats: JourneyBeat[]; total: number } {
  const beats: JourneyBeat[] = [];
  let at = 0;
  for (let stop = 1; stop <= 4; stop++) {
    const points = legPoints(stop);
    const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z));
    const total = lengths.reduce((a, b) => a + b, 0);
    const duration = round((total / 300) * JOURNEY_TIMING.roll);
    let run = 0;
    const times = [0, ...lengths.map((l) => round(((run += l) / total) * duration))];
    beats.push({ kind: "roll", stop: stop + 1, at, duration, points, times });
    if (stop === 4) {
      // Each gate rises as the ball comes within 150 units of it on the near stretch.
      const nearStart = at + times[2]!;
      const nearTime = times[3]! - times[2]!;
      const nearLength = STOP_X[4] - ROAD.left;
      GATE_X.forEach((x, i) => beats.push({ kind: "gate", gate: i + 1, at: round(nearStart + Math.max(0, ((x - 150 - ROAD.left) / nearLength) * nearTime)) }));
    }
    at = round(at + duration);
    beats.push({ kind: "hop", stop: stop + 1, at });
    at = round(at + HOP);
  }
  beats.push({ kind: "final", at, duration: JOURNEY_TIMING.final });
  return { beats, total: round(at + JOURNEY_TIMING.final) };
}

/** The sine.inOut ease GSAP uses for every camera move (TURN_EASE in journey-motion.tsx). */
export const sineInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

export type CameraMove = { at: number; duration: number; view: JourneyView };

/** The camera's moves, in order: towards the next waypoint's view over each roll and its hop; on the
 *  long leg to waypoint 5, only while the ball is on the far stretch and the diagonal (so the camera
 *  has settled before the gates rise); then to the final view. */
export function cameraMoves(): CameraMove[] {
  const moves: CameraMove[] = [];
  for (const beat of journeySchedule().beats) {
    if (beat.kind === "roll") {
      const duration = beat.points.length > 2 ? beat.times[2]! : beat.duration + HOP;
      moves.push({ at: beat.at, duration, view: viewAtStop(beat.stop) });
    } else if (beat.kind === "final") moves.push({ at: beat.at, duration: beat.duration, view: FINAL_VIEW });
  }
  return moves;
}

/** The camera at time t, as the timeline moves it (each move eased with sine.inOut). */
export function viewAt(t: number): JourneyView {
  let view = viewAtStop(1);
  for (const move of cameraMoves()) {
    if (t <= move.at) break;
    const k = sineInOut(Math.min(1, (t - move.at) / move.duration));
    const { view: target } = move;
    if (k < 1) return { yaw: view.yaw + (target.yaw - view.yaw) * k, tx: view.tx + (target.tx - view.tx) * k, tz: view.tz + (target.tz - view.tz) * k };
    view = target;
  }
  return view;
}

/** Where the ball is at time t (on the road; the hop's height comes on top). */
export function ballAt(t: number): Point3 {
  const { beats } = journeySchedule();
  let at = stopRoad(1);
  for (const beat of beats) {
    if (beat.kind !== "roll") continue;
    if (t <= beat.at) break;
    if (t >= beat.at + beat.duration) {
      at = stopRoad(beat.stop);
      continue;
    }
    const local = t - beat.at;
    const i = beat.times.findIndex((time, j) => j > 0 && local <= time);
    const a = beat.points[i - 1]!;
    const b = beat.points[i]!;
    const k = (local - beat.times[i - 1]!) / (beat.times[i]! - beat.times[i - 1]!);
    return { x: a.x + (b.x - a.x) * k, y: 0, z: a.z + (b.z - a.z) * k };
  }
  return at;
}
