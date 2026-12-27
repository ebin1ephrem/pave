/**
 * Approved exception: hero only (pending Ebin's confirmation)
 *
 * The home hero's drifting slabs. This is the one file on the site with continuous motion, and the only
 * one besides the drawn cursor that reads the pointer. What it reads stays in a local variable and is
 * used for the next drawing only: never kept, stored, logged or sent.
 *
 * - The loop runs only while the hero is on screen and the tab is visible, at most 60 times a second.
 * - Under reduced motion it draws one still picture: no loop and no pointer listener.
 * - On touch screens the slabs drift, and no pointer listener is added.
 * - Colours are the theme's own tokens, read once when it starts.
 */
import {
  DEPTH,
  DETAIL_PX,
  LIFT,
  MAX_STEP_S,
  between,
  centreOf,
  easeLift,
  flow,
  liftTarget,
  linePairs,
  makeSlabs,
  outline,
  paintOrder,
  quietAt,
  sizeOnScreen,
  slabCount,
  slabFaces,
  type Point,
  type Rect,
  type Slab,
} from "@/site/components/hero-field-geometry";

/** Set once the first picture is drawn: the canvas fades in once (src/index.css, "Hero field"). */
export const DRAWN_ATTR = "data-hero-drawn";
const MAX_DPR = 2;
const FRAME_MS = 1000 / 60;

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
  points.forEach((p, i) => (i ? ctx.lineTo(at.x + p.x * grow, at.y + p.y * grow) : ctx.moveTo(at.x + p.x * grow, at.y + p.y * grow)));
  ctx.closePath();
}

export function startHeroFlow(canvas: HTMLCanvasElement, hero: HTMLElement, options: { motion: boolean; pointer: boolean }): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => undefined;
  const ctx = context;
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

  /** The hero's size, and the words' own rectangles in it. */
  function measure() {
    const box = hero.getBoundingClientRect();
    width = box.width;
    height = box.height;
    const ratio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    words = Array.from(hero.querySelectorAll("[data-hero-words] > :not(div), [data-hero-words] > div > *")).map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top };
    });
    const wanted = slabCount(width, !options.pointer);
    if (wanted === count) return;
    count = wanted;
    slabs = makeSlabs(count);
  }

  function paintSlab(slab: Slab, at: Point, towards: Point) {
    const size = sizeOnScreen(slab, width);
    const radius = (size / 2) * (1 + (LIFT.scale - 1) * slab.lift);
    const faces = slabFaces(slab, radius, towards);
    // Behind the words everything is fainter, and its ink (shadow, tint and outlines) fainter again.
    const calm = quietAt(at, radius, words);
    const dark = (share: number) => tint(ink, ink, 0, share * calm);
    const strength = Math.min(1, between(DEPTH.alpha, slab.depth) * (1 + 0.25 * slab.lift)) * calm;

    // A small one: its lit cap, a thin edge and a plain shadow. Decided at rest, so lifting never changes it.
    if (size < DETAIL_PX) {
      const cap = faces.find((f) => f.kind !== "side" && f.facing);
      if (!cap) return;
      ctx.globalAlpha = strength;
      ctx.fillStyle = dark(0.07);
      trace(ctx, cap.points, { x: at.x + radius * 0.2, y: at.y + radius * (0.4 + 0.4 * slab.lift) });
      ctx.fill();
      ctx.fillStyle = cap.kind === "top" && slab.lime ? tint(lime, lime, 0, 0.95) : tint(paper, ink, 0.1 * calm, 0.55);
      trace(ctx, cap.points, at);
      ctx.fill();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = dark(0.16);
      ctx.stroke();
      return;
    }

    const edge = outline(faces.flatMap((f) => f.points));
    // The shadow: the outline again, lower and darker, twice for a soft edge.
    const drop = radius * (0.32 + 0.4 * slab.lift);
    ctx.globalAlpha = strength;
    ctx.fillStyle = dark(0.045);
    for (const grow of [1.16, 1]) {
      trace(ctx, edge, { x: at.x + drop * 0.45, y: at.y + drop }, grow);
      ctx.fill();
    }

    // Glass, lit from the upper left: one gradient for the caps, a deeper one for the sides.
    const glass = (from: number, to: number, alpha: number) => {
      const g = ctx.createLinearGradient(at.x - radius, at.y - radius, at.x + radius, at.y + radius);
      g.addColorStop(0, tint(paper, ink, from * calm, alpha));
      g.addColorStop(1, tint(paper, ink, to * calm, alpha));
      return g;
    };
    const cap = glass(0.02, 0.12, 0.55);
    const side = glass(0.1, 0.24, 0.55);
    for (const face of faces) {
      trace(ctx, face.points, at);
      ctx.fillStyle = face.kind === "top" && slab.lime ? tint(lime, lime, 0, face.facing ? 0.95 : 0.35) : face.kind === "side" ? side : cap;
      ctx.fill();
      if (!face.facing) continue;
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = dark(0.08);
      ctx.stroke();
      if (face.kind === "side") continue;
      // The bright edge: the cap's edges that look up and to the left.
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = tint(paper, paper, 0, 0.95);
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
    ctx.strokeStyle = dark(0.1);
    trace(ctx, edge, at);
    ctx.stroke();
  }

  function paint(seconds: number) {
    let over: Point | null = null;
    if (pointer) {
      const box = canvas.getBoundingClientRect();
      over = { x: pointer.x - box.left, y: pointer.y - box.top };
    }
    slabs = slabs.map((slab) => {
      const at = centreOf(slab, width, height);
      const target = over ? liftTarget(Math.hypot(over.x - at.x, over.y - at.y)) : 0;
      return { ...flow(slab, seconds), lift: easeLift(slab.lift, target, seconds) };
    });
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    const ordered = paintOrder(slabs);
    const places = ordered.map((slab) => ({ ...centreOf(slab, width, height), lift: slab.lift }));
    if (over) {
      ctx.lineWidth = 1;
      for (const [a, b] of linePairs(places)) {
        const [p, q] = [places[a]!, places[b]!];
        ctx.globalAlpha = Math.min(p.lift, q.lift) * quietAt({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 0, words);
        ctx.strokeStyle = tint(lime, lime, 0, 1);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
    }
    ordered.forEach((slab, i) => paintSlab(slab, places[i]!, over ? { x: over.x - places[i]!.x, y: over.y - places[i]!.y } : { x: 0, y: 0 }));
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
  hero.querySelectorAll("[data-hero-words]").forEach((el) => resize.observe(el));

  // Reduced motion: that one still picture, drawn again only when the size changes.
  if (!options.motion) return () => resize.disconnect();

  let frame = 0;
  let last = 0;
  let onScreen = false;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // At most 60 a second, whatever the screen's own rate.
    if (last && now - last < FRAME_MS - 2) return;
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
  if (options.pointer) {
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
