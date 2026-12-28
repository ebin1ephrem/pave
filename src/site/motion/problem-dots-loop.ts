/**
 * Approved exception: problem section only (pending Ebin's confirmation)
 *
 * Draws the home page's one layer of dots, a canvas over the whole window, behind the text: the climb's
 * staircase comes apart into them, they take the problem section's three shapes, and they gather into the
 * roadmap's cells. Shapes, camera and timing are in problem-dots-geometry.ts, dot-bridge-geometry.ts and
 * dot-passage.ts and follow from the four progress values the pinned sections' scroll timelines move
 * (problem-motion.tsx); this file only reads those.
 *
 * - The one continuous motion is an idle drift: each dot wobbles about a pixel around its place (none while
 *   it stands on the climb's or the roadmap's figure). The loop runs only between the climb's end and the
 *   roadmap's risen model and while the tab is visible, at most 60 times a second; otherwise the canvas is
 *   not shown and nothing runs.
 * - It listens to nothing but the tab being hidden and the sizes changing. Nothing is stored or sent.
 * - Still pictures (no motion, tiny windows) are drawn once, and again only when the size changes.
 * - Colours are the theme's own tokens, read once when it starts.
 */
import { COLOUR_NAMES, FACE_COLOURS, climbFaces, roadmapFaces, spread, type Face, type Spread } from "@/site/components/dot-bridge-geometry";
import { COLOUR, GATHER, LEAVE, SCATTER, SETTLE, SWAP, fadeAt, fillAt, inRange, through, type Passage } from "@/site/components/dot-passage";
import {
  BEATS,
  DOT,
  HAZE,
  STILLS,
  cameraAt,
  dotCount,
  isLime,
  makeCloud,
  morph,
  nearness,
  portraitPlace,
  projector,
  stagePlace,
  textOpacity,
  unitFor,
  wobble,
  type Cloud,
  type Seen,
} from "@/site/components/problem-dots-geometry";
import { VIEWS } from "@/site/components/roadmap-geometry";
import { STAGE_TOP, currentStage, introHeight, pixelRatio, sceneHeight, screenHeight } from "./stage";

const FRAME_MS = 1000 / 60;
/** Where the pinned stages' tops sit (px), as in problem-motion.tsx and roadmap-motion.tsx (tested to match).
 *  Held by CSS (stage.ts), the climb's and the roadmap's stand where the problem's does. */
export const TOPS = { problem: 88, roadmap: 80 } as const;
/** The dots are drawn ahead of time in this many sizes (px, from the first to the last), far to near. */
const SIZES = { count: 14, from: 2.8, to: 7 } as const;
/** The steps of a dot's change from the colour of the climb's face to its own. */
const STEPS = 6;
/** The hairline round a dot: width (px), and strength on lime and on a face's colour. */
const HAIRLINE = { px: 0.6, lime: 0.35, face: 0.18 } as const;
/** A dot on a solid figure: its nearness, and how much bigger it is while the two change places. */
const ON_FIGURE = { near: 0.5, swell: 0.3, fill: 0.5 } as const;
/** Dots fade out this close (px) to the shown text, to the window's foot and to the header. */
const TEXT_EDGE = 28;
const FOOT_EDGE = 24;
const HEAD_EDGE = 24;
const STILL_EDGE = 10;

type Box = { left: number; top: number; right: number; bottom: number };

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Rows of the sprite sheet: ink, lime, then for each face colour itself and its steps towards ink and lime. */
const rowOf = (face: number, lime: number, step: number) => (step >= STEPS ? lime : 2 + face * (1 + 2 * (STEPS - 1)) + (step ? 1 + lime * (STEPS - 1) + step - 1 : 0));

/** One dot per size and colour, side by side on a canvas of their own. */
function makeSprites(ratio: number, faces: boolean) {
  const cell = Math.ceil((SIZES.to + 2) * ratio);
  const sheet = document.createElement("canvas");
  sheet.width = cell * SIZES.count;
  sheet.height = cell * (faces ? rowOf(COLOUR_NAMES.length, 0, 0) : 2);
  const ctx = sheet.getContext("2d");
  if (!ctx) return null;
  const [soft, ink, lime] = [token("--color-ink-soft"), token("--color-ink"), token("--color-accent")];
  // Each row is a few fills one over another, each with its strength: colours are only ever mixed so.
  const draw = (row: number, fills: readonly (readonly [string, number])[], line: number) => {
    for (let s = 0; s < SIZES.count; s++) {
      const radius = ((SIZES.from + ((SIZES.to - SIZES.from) * s) / (SIZES.count - 1)) / 2) * ratio;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) ctx.lineTo(cell * (s + 0.5) + radius * Math.sin((i * Math.PI) / 3), cell * (row + 0.5) + radius * Math.cos((i * Math.PI) / 3));
      ctx.closePath();
      for (const [colour, strength] of fills) {
        ctx.globalAlpha = strength;
        ctx.fillStyle = colour;
        ctx.fill();
      }
      if (!line) continue;
      ctx.globalAlpha = line;
      ctx.lineWidth = HAIRLINE.px * ratio;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
  };
  draw(0, [[soft, 1]], 0);
  draw(1, [[lime, 1]], HAIRLINE.lime);
  if (faces)
    COLOUR_NAMES.forEach((name, f) => {
      const { token: base, over, share } = FACE_COLOURS[name];
      const own = [[token(`--color-${base}`), 1], [token(`--color-${over}`), share]] as const;
      draw(rowOf(f, 0, 0), own, HAIRLINE.face);
      [soft, lime].forEach((to, isLimeRow) => {
        for (let k = 1; k < STEPS; k++) draw(rowOf(f, isLimeRow, k), [...own, [to, k / STEPS]], HAIRLINE.face + ((isLimeRow ? HAIRLINE.lime : 0) - HAIRLINE.face) * (k / STEPS));
      });
    });
  return { sheet, cell };
}

/** A canvas that dots are put on, far to near. */
function makePainter(canvas: HTMLCanvasElement, faces: boolean) {
  const ctx = canvas.getContext("2d");
  let sprites: ReturnType<typeof makeSprites> = null;
  let ratio = 0;
  const bySize: number[][] = Array.from({ length: SIZES.count }, () => []);
  return {
    resize(width: number, height: number) {
      const now = pixelRatio(width, height, currentStage().touch, window.devicePixelRatio);
      canvas.width = Math.round(width * now);
      canvas.height = Math.round(height * now);
      if (now !== ratio || !sprites) sprites = makeSprites(now, faces);
      ratio = now;
    },
    dot(x: number, y: number, size: number, alpha: number, row: number) {
      if (alpha < 0.02) return;
      const s = Math.round(((size - SIZES.from) / (SIZES.to - SIZES.from)) * (SIZES.count - 1));
      bySize[Math.min(SIZES.count - 1, Math.max(0, s))]!.push(x, y, alpha, row);
    },
    clear() {
      ctx?.setTransform(1, 0, 0, 1, 0, 0);
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
    paint() {
      this.clear();
      bySize.forEach((dots, s) => {
        if (ctx && sprites) {
          const { sheet, cell } = sprites;
          for (let i = 0; i < dots.length; i += 4) {
            ctx.globalAlpha = dots[i + 2]!;
            ctx.drawImage(sheet, s * cell, dots[i + 3]! * cell, cell, cell, dots[i]! * ratio - cell / 2, dots[i + 1]! * ratio - cell / 2, cell, cell);
          }
        }
        dots.length = 0;
      });
    },
  };
}

const sizeAt = (near: number) => DOT.size[0] + (DOT.size[1] - DOT.size[0]) * near;
const strengthAt = (near: number, formed: number) => (HAZE.alpha + (1 - HAZE.alpha) * formed) * (DOT.alpha[0] + (DOT.alpha[1] - DOT.alpha[0]) * near);

/** What the pinned sections' timelines move, and the call when the layer's stretch of the page is entered or
 *  left, or was measured again. */
export interface DotState extends Passage {
  active: boolean;
  onActive: (() => void) | null;
}

/** A second stretch of the page, further down, that the same canvas and the same frames serve: the home page's
 *  ending (closing-dots.ts). `full`: past that stretch, one last picture stays. */
export interface LaterStretch {
  state: { active: boolean; full: boolean; onActive: (() => void) | null };
  measure(width: number, height: number, full: number): void;
  draw(canvas: HTMLCanvasElement, clock: number): void;
}

/** The figures and texts the layer works between, found by the sections' own attributes. */
function findParts(root: HTMLElement) {
  const one = (selector: string, from: ParentNode = document) => from.querySelector<HTMLElement>(selector);
  const climb = one("[data-climb-mode]");
  const roadmap = one("[data-roadmap-mode]");
  const parts = {
    climb,
    climbStage: climb && one(".climb-stage", climb),
    scene: climb && one(".climb-scene", climb),
    stage: one(".problem-stage", root),
    columns: one(".problem-items", root),
    roadmap,
    roadmapStage: roadmap && one(".roadmap-stage", roadmap),
    object: roadmap && one("[data-roadmap-object]", roadmap),
  };
  return Object.values(parts).every(Boolean) ? (parts as { [K in keyof typeof parts]: HTMLElement }) : null;
}

/** The boxes of an element's lines of text, from `from`'s top (y) and the window's left (x). */
function lineBoxes(el: Element, from: DOMRect): Box[] {
  const range = document.createRange();
  range.selectNodeContents(el);
  // The same line comes once for the text and once for each element round it.
  const seen = new Set<string>();
  return Array.from(range.getClientRects())
    .filter((r) => {
      const key = [r.left, r.right, r.top].map(Math.round).join();
      return r.width > 1 && !seen.has(key) && seen.add(key);
    })
    .map((r) => ({ left: r.left, right: r.right, top: r.top - from.top, bottom: r.bottom - from.top }));
}

/** The layer. It draws itself whenever `state.active`, and stops and goes away otherwise. Returns the
 *  clean-up, or null when the climb or the roadmap is not on the page as expected. */
export function startDotLayer(canvas: HTMLCanvasElement, root: HTMLElement, state: DotState, later: LaterStretch | null = null): (() => void) | null {
  const parts = findParts(root);
  if (!parts) return null;
  const painter = makePainter(canvas, true);
  const doc = document.documentElement;
  let cloud: Cloud | null = null;
  let places = new Float32Array(0);
  let forms = new Float32Array(0);
  /** Which dot of a figure each dot is: shuffled, so the colours mix. */
  let order: number[] = [];
  let [width, height, span, left] = [0, 0, 0, 0];
  /** The page's travel (px) in the parts `a`, a beat and `b`. */
  let travel = { a: 0, beat: 0, b: 0 };
  let climb: Spread & { x: number; y: number };
  let cells: Spread & { x: number; y: number; faces: Face[] };
  let words: { climb: Box[]; head: Box[]; items: Box[][]; roadmap: Box[] };
  /** The tops (px) the climb's and the roadmap's stages are held at, and whether scenes stand over their text. */
  let tops: { climb: number; roadmap: number } = { climb: 0, roadmap: TOPS.roadmap };
  let portrait = false;
  let clock = 0;

  function measure() {
    const shape = currentStage();
    [width, height] = [doc.clientWidth, screenHeight()];
    portrait = shape.layout === "portrait";
    // The canvas also covers what the address bar leaves free when it goes.
    const full = shape.full ?? height;
    painter.resize(width, full);
    later?.measure(width, height, full);
    const wanted = dotCount(width, shape.touch);
    if (cloud?.count !== wanted) {
      cloud = makeCloud(wanted);
      places = new Float32Array(wanted * 3);
      forms = new Float32Array(wanted);
      order = Array.from({ length: wanted }, (_, i) => i).sort((a, b) => cloud!.stagger[a]! - cloud!.stagger[b]!);
      // Dots that set off together must not sit together: step through the figure's dots instead.
      const at = order.slice();
      order.forEach((dot, i) => (at[dot] = (i * 1009) % wanted));
      order = at;
    }
    const { climb: section, climbStage, scene, stage, columns, roadmap, roadmapStage, object } = parts!;
    const box = (el: HTMLElement) => el.getBoundingClientRect();
    const [atRoot, atSection, atClimb, atScene, atStage, atColumns, atRoadmap, atRoadStage, atObject] = [root, section, climbStage, scene, stage, columns, roadmap, roadmapStage, object].map(box) as DOMRect[];
    [left, span] = [atColumns!.left, atColumns!.width];
    tops = shape.held === "gsap" ? { climb: (height - atClimb!.height) / 2, roadmap: TOPS.roadmap } : { climb: STAGE_TOP, roadmap: STAGE_TOP };
    const intro = introHeight(roadmap);
    // Every distance is between two places on the page, so it holds wherever the page is scrolled to.
    const climbEnd = atSection!.bottom - atClimb!.height - tops.climb;
    const [problemStart, problemEnd] = [atRoot!.top - TOPS.problem, atRoot!.bottom - height];
    travel = { a: problemStart - climbEnd, beat: (problemEnd - problemStart) / BEATS, b: atRoadmap!.top + roadmap.clientTop + intro - tops.roadmap - problemEnd };
    const inset = sizeAt(ON_FIGURE.near) / 2;
    climb = {
      ...spread(climbFaces(atScene!.width), wanted, inset),
      x: atScene!.left + atScene!.width / 2,
      y: tops.climb + atScene!.top - atClimb!.top + atScene!.height / 2,
    };
    const { box: view, poses } = VIEWS[shape.layout];
    const faces = roadmapFaces(Math.min(atObject!.width / view.width, atObject!.height / view.height), poses[0]!);
    cells = { ...spread(faces, wanted, inset), faces, x: atObject!.left + atObject!.width / 2, y: tops.roadmap + atObject!.top - atRoadStage!.top + atObject!.height / 2 };
    const all = (from: ParentNode, selector: string) => Array.from(from.querySelectorAll(selector));
    words = {
      climb: all(climbStage, "h2, .lede, [data-climb-row]").flatMap((el) => lineBoxes(el, atClimb!)),
      head: all(root.parentElement!, "h2, .lede").flatMap((el) => lineBoxes(el, atRoot!)),
      items: all(stage, "[data-problem-text]").map((el) => lineBoxes(el, atStage!)),
      roadmap: [
        // In portrait the heading stands before the stage, which may be held somewhere below it by now.
        ...all(roadmap, "[data-stage-intro] .roadmap-head").flatMap((el) => lineBoxes(el, new DOMRect(0, atRoadmap!.top + roadmap.clientTop + intro))),
        ...[...all(roadmapStage, ".roadmap-head"), ...all(roadmapStage, "[data-roadmap-text]").slice(0, 1)].flatMap((el) => lineBoxes(el, atRoadStage!)),
      ],
    };
  }

  /** The texts near the dots now, where they are in the window, and how visible each is. */
  function shownWords({ a, beat, b }: Passage) {
    const out: { box: Box; amount: number }[] = [];
    const put = (boxes: readonly Box[], y: number, amount: number) => {
      if (amount <= 0) return;
      for (const r of boxes) {
        const box = { left: r.left, right: r.right, top: r.top + y, bottom: r.bottom + y };
        if (box.bottom > -TEXT_EDGE && box.top < height + TEXT_EDGE) out.push({ box, amount });
      }
    };
    if (a < 1) put(words.climb, tops.climb - a * travel.a, 1);
    const top = TOPS.problem + (1 - a) * travel.a;
    put(words.head, top - beat * travel.beat, 1);
    words.items.forEach((boxes, i) => put(boxes, top - b * travel.b, textOpacity(i, beat)));
    if (b > 0) put(words.roadmap, tops.roadmap + (1 - b) * travel.b, 1);
    return out;
  }

  function draw() {
    if (!cloud) return;
    const { a, beat, b, c } = state;
    morph(cloud, beat, places, forms);
    const see = projector(cameraAt(beat));
    const place = portrait ? portraitPlace(beat, width, sceneHeight(height - TOPS.problem)) : { ...stagePlace(beat, { left, width: span }, width, height - TOPS.problem), y: (height - TOPS.problem) / 2 };
    const { unit, x: middle } = place;
    const centre = TOPS.problem + place.y;
    const clear = shownWords(state);
    // Where any text is at all: most dots are nowhere near.
    const zone = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const { box } of clear) {
      zone.left = Math.min(zone.left, box.left - TEXT_EDGE);
      zone.top = Math.min(zone.top, box.top - TEXT_EDGE);
      zone.right = Math.max(zone.right, box.right + TEXT_EDGE);
      zone.bottom = Math.max(zone.bottom, box.bottom + TEXT_EDGE);
    }
    const at: Seen = { x: 0, y: 0, scale: 1 };
    // Until the solid staircase has gone, the dots on it move up the window with it; then they stay.
    const ride = Math.min(a, SWAP.to) * travel.a;
    const arrive = clamp(a / SWAP.dots);
    const slots = Array.from({ length: 7 }, (_, s) => ({ fill: fillAt(c, s), stay: 1 - fadeAt(c, s) }));
    for (let i = 0; i < cloud.count; i++) {
      const stagger = cloud.stagger[i]!;
      let px = places[i * 3]!;
      let py = places[i * 3 + 1]!;
      let pz = places[i * 3 + 2]!;
      let form = forms[i]!;
      // In the haze between the climb and scene 1, and between scene 3 and the roadmap.
      const joined = a < 1 ? through(GATHER, a, stagger) : b > 0 ? 1 - through(SCATTER, b, stagger) : 1;
      if (joined < 1) {
        px = cloud.haze[i * 3]! + (px - cloud.haze[i * 3]!) * joined;
        py = cloud.haze[i * 3 + 1]! + (py - cloud.haze[i * 3 + 1]!) * joined;
        pz = cloud.haze[i * 3 + 2]! + (pz - cloud.haze[i * 3 + 2]!) * joined;
        form *= joined;
      }
      see(px, py, pz, at);
      const near = nearness(at.scale);
      let x = middle + at.x * unit;
      let y = centre + at.y * unit;
      let size = sizeAt(near);
      let alpha = strengthAt(near, form);
      let row = isLime(i) ? 1 : 0;
      let free = 1;
      const mine = order[i]!;
      if (a < 1) {
        free = through(LEAVE, a, stagger);
        const swell = 1 + ON_FIGURE.swell * (1 - clamp((a - SWAP.to) / 0.1));
        x += (climb.x + climb.places[mine * 2]! - x) * (1 - free);
        y += (climb.y + climb.places[mine * 2 + 1]! - ride - y) * (1 - free);
        size += (sizeAt(ON_FIGURE.near) * swell - size) * (1 - free);
        alpha += (arrive - alpha) * (1 - free);
        row = rowOf(climb.colour[mine]!, row, Math.round(through(COLOUR, a, stagger) * STEPS));
      } else if (b > 0) {
        const on = through(SETTLE, b, stagger);
        free = 1 - on;
        const slot = slots[cells.faces[cells.face[mine]!]!.slot]!;
        x += (cells.x + cells.places[mine * 2]! - x) * on;
        y += (cells.y + cells.places[mine * 2 + 1]! - y) * on;
        size += (sizeAt(ON_FIGURE.near) * (1 + ON_FIGURE.fill * slot.fill) - size) * on;
        alpha = (alpha + (1 - alpha) * on) * slot.stay;
      }
      x += free * wobble(cloud.phase[i * 2]!, clock);
      y += free * wobble(cloud.phase[i * 2 + 1]!, clock);
      alpha *= clamp((height - y) / FOOT_EDGE) * clamp((y - TOPS.problem + HEAD_EDGE) / HEAD_EDGE);
      if (alpha < 0.02) continue;
      const byText = x > zone.left && x < zone.right && y > zone.top && y < zone.bottom;
      for (let t = 0; byText && t < clear.length; t++) {
        const { box, amount } = clear[t]!;
        const gap = Math.max(box.left - x, x - box.right, box.top - y, y - box.bottom) / TEXT_EDGE;
        if (gap < 1) alpha *= 1 - amount * (1 - Math.max(0, gap));
      }
      painter.dot(x, y, size, alpha, row);
    }
    painter.paint();
  }

  /** The climb's solid staircase gives way to the dots on it, in the same frame as they are drawn. */
  const giveWay = () => {
    const shows = 1 - clamp(state.a / SWAP.to);
    parts.scene.style.opacity = shows < 1 ? String(shows) : "";
  };

  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    if (!state.active && !later?.state.active) {
      // The last frame: by now the timelines have set the values this end of the stretch leaves behind.
      frame = 0;
      giveWay();
      painter.clear();
      canvas.hidden = !later?.state.full;
      if (later?.state.full) later.draw(canvas, clock);
      return;
    }
    frame = requestAnimationFrame(tick);
    // At most 60 a second, whatever the screen's own rate.
    if (last && now - last < FRAME_MS - 2) return;
    if (last) clock += Math.min(0.05, (now - last) / 1000);
    last = now;
    giveWay();
    if (later?.state.active) later.draw(canvas, clock);
    else if (inRange(state)) draw();
    else painter.clear();
  };
  const update = () => {
    const run = !document.hidden;
    if (state.active || later?.state.active || later?.state.full) {
      measure();
      canvas.hidden = false;
    }
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const resize = new ResizeObserver(() => (later?.state.active || later?.state.full ? update() : state.active && measure()));
  for (const el of [doc, root, parts.scene, parts.object]) resize.observe(el);
  state.onActive = update;
  if (later) later.state.onActive = update;
  document.addEventListener("visibilitychange", update);
  update();

  return () => {
    state.onActive = null;
    if (later) later.state.onActive = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    resize.disconnect();
    document.removeEventListener("visibilitychange", update);
    canvas.hidden = true;
    parts.scene.style.opacity = "";
  };
}

/** One still picture of a scene in its finished pose, drawn again only when the size changes. */
export function drawProblemStill(canvas: HTMLCanvasElement, beat: number): () => void {
  const painter = makePainter(canvas, false);
  const progress = STILLS[Math.min(BEATS - 1, beat)]!;
  let cloud: Cloud | null = null;
  const draw = () => {
    const { width, height } = canvas.getBoundingClientRect();
    painter.resize(width, height);
    const wanted = dotCount(window.innerWidth, currentStage().touch);
    if (cloud?.count !== wanted) cloud = makeCloud(wanted);
    const places = new Float32Array(wanted * 3);
    const forms = new Float32Array(wanted);
    morph(cloud, progress, places, forms);
    const see = projector(cameraAt(progress));
    const at: Seen = { x: 0, y: 0, scale: 1 };
    const unit = unitFor(width, height);
    for (let i = 0; i < wanted; i++) {
      see(places[i * 3]!, places[i * 3 + 1]!, places[i * 3 + 2]!, at);
      const y = height / 2 + at.y * unit;
      const near = nearness(at.scale);
      painter.dot(width / 2 + at.x * unit, y, sizeAt(near), strengthAt(near, forms[i]!) * clamp(Math.min(y, height - y) / STILL_EDGE), isLime(i) ? 1 : 0);
    }
    painter.paint();
  };
  draw();
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  return () => resize.disconnect();
}
