/**
 * Approved exception: hero only (pending Ebin's confirmation)
 *
 * The home hero's slabs, drifting in a cone that narrows to the left. This is the one file on the site with continuous motion, and the only
 * one besides the drawn cursor that reads the pointer. What it reads stays in a local variable and is
 * used for the next drawing only: never kept, stored, logged or sent.
 *
 * - The loop runs only while the hero is on screen and the tab is visible, at most 60 times a second (30 on touch).
 * - Under reduced motion it draws one still picture: no loop and no pointer listener.
 * - On touch screens the slabs drift, and no pointer listener is added.
 * - Colours are the theme's own tokens, read once when it starts.
 * - Its band mode draws the slim band behind the other public pages' titles (src/site/components/slab-band.tsx):
 *   fewer slabs, no cone, and never a pointer listener.
 */
import {
  DEPTH,
  DETAIL_PX,
  FAR,
  FLAT_PX,
  LIFT,
  LINES,
  MAX_STEP_S,
  QUIET,
  attract,
  bandCount,
  bandPlace,
  between,
  drift,
  facingCap,
  flow,
  inBand,
  inkAt,
  isStray,
  linePairs,
  makeSlabs,
  makeStragglers,
  outline,
  paintOrder,
  placeOf,
  quietAt,
  sizeOnScreen,
  slabCount,
  slabFaces,
  strayAlpha,
  strayAt,
  strayCount,
  type Point,
  type Rect,
  type Slab,
} from "@/site/components/hero-field-geometry";
import { currentStage, pixelRatio } from "./stage";

/** Set once the first picture is drawn: the canvas fades in once (src/index.css, "Hero field"). */
export const DRAWN_ATTR = "data-hero-drawn";

const FRAME_MS = 1000 / 60;
/** On touch every other frame is enough: on a phone a slab moves under a pixel between two pictures. */
const TOUCH_FRAME_MS = 1000 / 30;

type Rgb = readonly [number, number, number];
type Paint = CanvasRenderingContext2D;

/** A token's colour as numbers, by letting the canvas read it. */
function readToken(ctx: Paint, name: string): Rgb {
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = String(ctx.fillStyle).slice(1);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
}
/** `share` of b mixed into a, at an opacity. */
const tint = (a: Rgb, b: Rgb, share: number, alpha: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * share)).join(" ")} / ${alpha})`;

function trace(ctx: Paint, points: readonly Point[], at: Point, grow = 1) {
  ctx.beginPath();
  // The first lineTo of a new path is a moveTo.
  for (const p of points) ctx.lineTo(at.x + p.x * grow, at.y + p.y * grow);
  ctx.closePath();
}

/** The boxes of an element's lines of text; a button's own box. */
function boxesOf(el: Element): DOMRect[] {
  if (el.matches("a, button")) return [el.getBoundingClientRect()];
  const boxes: DOMRect[] = [];
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    boxes.push(...range.getClientRects());
  }
  return boxes;
}

/** `band`: draw the band instead of the hero; `words` is the element its words are in, which is not the band. */
export interface HeroFlowOptions {
  motion: boolean;
  pointer: boolean;
  band?: { words: HTMLElement };
}

export function startHeroFlow(canvas: HTMLCanvasElement, hero: HTMLElement, options: HeroFlowOptions): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => undefined;
  const ctx = context;
  const { band } = options;
  const wordsIn = band?.words ?? hero;
  const answers = options.pointer && !band;
  const place = band ? bandPlace : placeOf;
  const paper = readToken(ctx, "--color-canvas");
  const ink = readToken(ctx, "--color-ink");
  const lime = readToken(ctx, "--color-accent");

  let width = 0;
  let height = 0;
  let words: Rect[] = [];
  let slabs: Slab[] = [];
  let count = 0;
  /** Where the pointer is in the window while it is over the hero; nothing else keeps it. */
  let pointer: Point | null = null;

  /** The colours at a strength (the quiet zone's), kept in 20 steps so they are not built for every slab. */
  const kept = new Map<number, ReturnType<typeof mix>>();
  function mix(quiet: number) {
    const calm = inkAt(quiet);
    const dark = (share: number) => tint(ink, ink, 0, share * calm);
    const glass = (share: number) => tint(paper, ink, share * calm, 0.55);
    const green = (alpha: number) => tint(lime, lime, 0, alpha * (calm / quiet));
    return {
      shadow: dark(0.045), plainShadow: dark(0.07), flat: dark(0.14), edge: dark(0.16), face: dark(0.08), outline: dark(0.1),
      cap: [glass(0.02), glass(0.12)], side: [glass(0.1), glass(0.24)], plainCap: glass(0.08), plainSide: glass(0.18), small: glass(0.1),
      lime: green(0.95), limeUnder: green(0.35), light: tint(paper, paper, 0, 0.95),
    } as const;
  }
  function coloursAt(quiet: number) {
    const step = Math.round(quiet * 20);
    const known = kept.get(step) ?? mix(step / 20);
    kept.set(step, known);
    return known;
  }

  /** The hero's size, and the rectangles of its lines of words and buttons. */
  function measure() {
    const box = hero.getBoundingClientRect();
    width = box.width;
    height = box.height;
    const ratio = pixelRatio(width, height, currentStage().touch, window.devicePixelRatio);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    words = Array.from(wordsIn.querySelectorAll("[data-hero-words] > :not(div), [data-hero-words] > div > *"))
      .flatMap(boxesOf)
      .map((r) => ({ left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top }));
    const wanted = band ? bandCount(width, currentStage().touch) : slabCount(width, !options.pointer);
    if (wanted === count) return;
    count = wanted;
    slabs = band ? makeSlabs(count).map(inBand) : [...makeSlabs(count), ...makeStragglers(strayCount(width, !options.pointer))];
  }

  function paintSlab(slab: Slab, at: Point) {
    const fade = isStray(slab) ? strayAlpha(slab, strayAt(slab, width, height).x) : 1;
    if (!fade) return;
    const size = sizeOnScreen(slab, width);
    const radius = (size / 2) * (1 + (LIFT.scale - 1) * slab.lift);
    // Still outside the hero, its shadow too: a slab turns inside its radius, a shadow falls less than one below.
    if (at.x < -2.5 * radius || at.x > width + 2.5 * radius) return;
    // Behind the words everything is fainter, and its colour (shadow, tint, outlines, lime) fainter again.
    const quiet = quietAt(at, radius, words);
    const colour = coloursAt(quiet);
    const strength = Math.min(1, between(DEPTH.alpha, slab.depth) * (1 + 0.25 * slab.lift)) * quiet * fade;

    // A small one: its lit cap, a thin edge and a plain shadow; a smaller one, the cap alone. Decided at
    // rest, so lifting never changes it.
    if (size < DETAIL_PX) {
      const cap = facingCap(slab, radius);
      if (!cap) return;
      const flat = size < FLAT_PX;
      ctx.globalAlpha = strength;
      if (!flat) {
        ctx.fillStyle = colour.plainShadow;
        trace(ctx, cap.points, { x: at.x + radius * 0.2, y: at.y + radius * (0.4 + 0.4 * slab.lift) });
        ctx.fill();
      }
      ctx.fillStyle = cap.kind === "top" && slab.lime ? colour.lime : flat ? colour.flat : colour.small;
      trace(ctx, cap.points, at);
      ctx.fill();
      if (flat) return;
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = colour.edge;
      ctx.stroke();
      return;
    }

    const plain = slab.depth < FAR || quiet <= QUIET.alpha;
    const faces = slabFaces(slab, radius);
    // Both caps' corners are all there are; the sides only join them.
    const edge = outline(faces.filter((f) => f.kind !== "side").flatMap((f) => f.points));
    // The shadow: the outline again, lower and darker, twice for a soft edge.
    const drop = radius * (0.32 + 0.4 * slab.lift);
    ctx.globalAlpha = strength;
    ctx.fillStyle = plain ? colour.plainShadow : colour.shadow;
    for (const grow of plain ? [1.08] : [1.16, 1]) {
      trace(ctx, edge, { x: at.x + drop * 0.45, y: at.y + drop }, grow);
      ctx.fill();
    }

    // Glass, lit from the upper left: one gradient for the caps, a deeper one for the sides.
    const glass = ([from, to]: readonly [string, string]) => {
      const g = ctx.createLinearGradient(at.x - radius, at.y - radius, at.x + radius, at.y + radius);
      g.addColorStop(0, from);
      g.addColorStop(1, to);
      return g;
    };
    const cap = plain ? colour.plainCap : glass(colour.cap);
    const side = plain ? colour.plainSide : glass(colour.side);
    for (const face of faces) {
      if (plain && !face.facing) continue;
      trace(ctx, face.points, at);
      ctx.fillStyle = face.kind === "top" && slab.lime ? (face.facing ? colour.lime : colour.limeUnder) : face.kind === "side" ? side : cap;
      ctx.fill();
      if (!face.facing) continue;
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = colour.face;
      ctx.stroke();
      if (face.kind === "side") continue;
      // The bright edge: the cap's edges that look up and to the left.
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = colour.light;
      ctx.beginPath();
      face.points.forEach((p, i) => {
        const q = face.points[(i + 1) % face.points.length]!;
        if (p.x + q.x + p.y + q.y > -radius * 0.5) return;
        ctx.moveTo(at.x + p.x * 0.96, at.y + p.y * 0.96);
        ctx.lineTo(at.x + q.x * 0.96, at.y + q.y * 0.96);
      });
      ctx.stroke();
    }
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = colour.outline;
    trace(ctx, edge, at);
    ctx.stroke();
  }

  function paint(seconds: number) {
    let over: Point | null = null;
    if (pointer) {
      const box = canvas.getBoundingClientRect();
      over = { x: pointer.x - box.left, y: pointer.y - box.top };
      // Scrolled away from under a pointer that has not moved.
      if (over.x < 0 || over.x > width || over.y < 0 || over.y > height) over = null;
    }
    if (band) slabs = slabs.map((slab) => inBand(flow(slab, seconds)));
    else slabs = slabs.map((slab) => attract(isStray(slab) ? drift(slab, seconds, width, height) : flow(slab, seconds), over, seconds, width, height));
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    const ordered = paintOrder(slabs);
    const places = ordered.map((slab) => ({ ...place(slab, width, height), lift: slab.lift }));
    // They fade with the slabs' lift, so they also let go gently.
    for (const [a, b] of linePairs(places)) {
      const [p, q] = [places[a]!, places[b]!];
      ctx.lineWidth = 1;
      ctx.globalAlpha = ((Math.min(p.lift, q.lift) - LINES.from) / (1 - LINES.from)) * quietAt({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 0, words);
      ctx.strokeStyle = tint(lime, lime, 0, 1);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    ordered.forEach((slab, i) => paintSlab(slab, places[i]!));
    ctx.globalAlpha = 1;
  }

  measure();
  paint(0);
  canvas.setAttribute(DRAWN_ATTR, options.motion ? "moving" : "still");
  const resize = new ResizeObserver(() => {
    measure();
    paint(0);
  });
  resize.observe(hero);
  wordsIn.querySelectorAll("[data-hero-words]").forEach((el) => resize.observe(el));

  // Reduced motion: that one still picture, drawn again only when the size changes.
  if (!options.motion) return () => resize.disconnect();

  let frame = 0;
  let last = 0;
  let onScreen = false;
  const pace = currentStage().touch ? TOUCH_FRAME_MS : FRAME_MS;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // At most 60 a second (30 on touch), whatever the screen's own rate.
    if (last && now - last < pace - 2) return;
    const seconds = last ? Math.min(MAX_STEP_S, (now - last) / 1000) : 0;
    last = now;
    paint(seconds);
  };
  const update = () => {
    const run = onScreen && !document.hidden;
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]!.isIntersecting;
    update();
  });
  seen.observe(hero);
  document.addEventListener("visibilitychange", update);

  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
  };
  const leave = () => {
    pointer = null;
  };
  if (answers) {
    hero.addEventListener("pointermove", move, { passive: true });
    hero.addEventListener("pointerleave", leave);
  }

  return () => {
    onScreen = false;
    update();
    resize.disconnect();
    seen.disconnect();
    document.removeEventListener("visibilitychange", update);
    hero.removeEventListener("pointermove", move);
    hero.removeEventListener("pointerleave", leave);
    pointer = null;
  };
}
