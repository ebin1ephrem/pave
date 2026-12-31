import type { IntroStage } from "./intro-boot";
import { LETTERS, UNITS_PER_EM } from "./intro-letters";
import { BODY_SHARE, between, makeThread, threadAt, type Point, type Thread } from "./intro-thread";

/**
 * The landing intro's drawing: a lime thread crosses the screen and traces the letters of the header's
 * wordmark (intro-thread.ts), the trace turns to ink and fills, and the wordmark travels to its place in
 * the header while the white overlay fades. Fetched by intro-boot.ts, which decides whether it plays and
 * can stop it at any moment.
 *
 * - Its frame loop is finite: it ends when the fill is complete, or at once on stop.
 * - The words, font and place are the header's own. Nothing is listened to but the window's size.
 * - Times are counted from the first moment of the overlay. When the drawing arrives late, or the page's own
 *   start holds a frame up, the clock waits instead of jumping ahead: LATE_MS in all, so that the intro
 *   is over before the failsafe.
 */

/** Milliseconds from the start of the overlay. */
export const INTRO_TIMES = { thread: 300, traced: 2000, inked: 2400, filled: 3000, end: 3800 } as const;
/** How much later than planned the sequence may end, for a late start and held-up frames together. */
export const LATE_MS = 900;
/** A frame that took longer than this was held up. */
const FRAME_MS = 50;
/** The size the intro's wordmark had first: a share of the window's width, up to a limit in px. */
export const FORMER_SIZE = { share: 0.22, max: 300 } as const;
/** Its size now, as a share of that. */
export const SIZE_NOW = 0.3;
export const introFontSize = (width: number) => SIZE_NOW * Math.min(FORMER_SIZE.max, width * FORMER_SIZE.share);
export const WORDMARK = "#site-home [data-wordmark]";

/** The thread's width at its tail and its head, and the trace's: thinner on small letters. */
const TAIL_PX = 1;
const headPx = (size: number) => Math.min(3, Math.max(2, size / 28));
const tracePx = (size: number) => Math.min(2, Math.max(1.25, size / 42));
/** The body fades in this many steps from tail to head. */
const FADE_STEPS = 48;
const MAX_DPR = 3;
/** Room above and below the letters for the weave, in px. */
const ROOM = 24;
const TRAVEL_EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
type Rgb = readonly number[];
/** `share` of colour b mixed into a. */
const mix = (a: Rgb, b: Rgb, share: number) => `#${a.map((v, i) => Math.round(v + (b[i]! - v) * share).toString(16).padStart(2, "0")).join("")}`;

export function playIntro(stage: IntroStage): () => void {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const ctx = context;
  canvas.className = "intro-canvas";
  canvas.setAttribute("aria-hidden", "true");

  // The real text. It waits behind the overlay exactly where the header's wordmark is, at that size.
  const traveller = document.createElement("div");
  traveller.className = "intro-wordmark";
  traveller.setAttribute("aria-hidden", "true");
  const words = document.createTextNode("");
  const baseline = document.createElement("span");
  baseline.className = "intro-baseline";
  traveller.append(words, baseline);

  /** A token's colour as numbers, by letting the canvas read it. */
  const token = (name: string): Rgb => {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const hex = String(ctx.fillStyle).slice(1);
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  };
  const [paper, lime, ink] = [token("--color-canvas"), token("--color-accent"), token("--color-ink")];
  const letters = LETTERS.map(({ x, contours }) => ({ x, path: new Path2D(contours.join("")), contours: contours.map((c) => new Path2D(c)) }));

  let mark: HTMLElement | null = null;
  let fontReady = false;
  let phase: "waiting" | "drawing" | "travelling" = "waiting";
  let stopped = false;
  let frame = 0;
  let moves: Animation[] = [];
  /** When the sequence's clock started, and when on it the thread did. */
  let began = stage.began;
  let threadFrom = 0;
  let last = 0;
  let spare: number = LATE_MS;
  let headerSize = 0;
  let thread: Thread = { pieces: [], length: 0 };
  let ratio = 1;
  /** The canvas's own size in px. */
  let area = { width: 0, height: 0 };
  /** Where the wordmark is big and centred: on the page, and its text's start and baseline on the canvas. */
  let big = { x: 0, y: 0, size: 0, transform: "none" };
  let origin: Point = { x: 0, y: 0 };

  /** Finds the header's wordmark and takes its words and font. */
  function adopt(): boolean {
    mark = document.querySelector<HTMLElement>(WORDMARK);
    if (!mark) return false;
    const style = getComputedStyle(mark);
    headerSize = parseFloat(style.fontSize);
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    words.data = mark.textContent ?? "";
    traveller.style.font = font;
    traveller.style.lineHeight = style.lineHeight;
    traveller.style.letterSpacing = style.letterSpacing;
    stage.host.prepend(traveller);
    document.fonts.load(font, words.data).then((faces) => (faces.length ? (fontReady = true) : stage.finish()), stage.finish);
    return true;
  }

  /** Puts the traveller on the header's wordmark, and works out where it is big and centred. */
  function place() {
    const box = mark!.getBoundingClientRect();
    traveller.style.left = `${box.left}px`;
    traveller.style.top = `${box.top}px`;
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const size = introFontSize(width);
    const scale = size / headerSize;
    // The text starts and stands on whole pixels, as the browser draws it, so the canvas and the real text agree.
    const stands = (baseline.getBoundingClientRect().bottom - traveller.getBoundingClientRect().top) * scale;
    const x = Math.round((width - box.width * scale) / 2);
    const y = Math.round((height - box.height * scale) / 2 + stands) - stands;
    big = { x, y, size, transform: `translate(${x - box.left}px, ${y - box.top}px) scale(${scale})` };
  }

  /** Fits the canvas, a band across the screen, and lays the thread through the letters. */
  function prepare() {
    const box = traveller.getBoundingClientRect();
    const scale = big.size / headerSize;
    const width = document.documentElement.clientWidth;
    area = { width, height: Math.ceil(box.height * scale) + 2 * ROOM };
    ratio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    canvas.width = Math.round(area.width * ratio);
    canvas.height = Math.round(area.height * ratio);
    Object.assign(canvas.style, { left: "0px", top: `${big.y - ROOM}px`, width: `${area.width}px`, height: `${area.height}px` });
    origin = { x: big.x, y: ROOM + (baseline.getBoundingClientRect().bottom - box.top) * scale };
    thread = makeThread({ x: origin.x, baseline: origin.y, size: big.size, width });
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  /** Draws with a letter's own font units, y from the baseline. */
  function inLetter(x: number, paint: (unit: number) => void) {
    const unit = big.size / UNITS_PER_EM;
    ctx.setTransform(ratio * unit, 0, 0, ratio * unit, ratio * (origin.x + x * unit), ratio * origin.y);
    paint(unit);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function line(points: readonly Point[]) {
    if (points.length < 2) return;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }

  function draw(at: number) {
    const { tail, head, body, traced } = threadAt(thread, clamp((at - threadFrom) / (INTRO_TIMES.traced - threadFrom)));
    const inked = clamp((at - INTRO_TIMES.traced) / (INTRO_TIMES.inked - INTRO_TIMES.traced));
    const fill = clamp((at - INTRO_TIMES.inked) / (INTRO_TIMES.filled - INTRO_TIMES.inked));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, area.width, area.height);

    // The thread, tail first, from the paper's colour to lime, so the brighter part covers the paler.
    const full = thread.length * BODY_SHARE;
    for (let i = 0; i < FADE_STEPS; i++) {
      const [a, b] = [head - full * (1 - i / FADE_STEPS), head - full * (1 - (i + 1) / FADE_STEPS)];
      if (b <= tail) continue;
      const share = (i + 1) / FADE_STEPS;
      ctx.strokeStyle = mix(paper, lime, share);
      ctx.lineWidth = TAIL_PX + (headPx(big.size) - TAIL_PX) * share;
      for (const piece of body) line(between(piece, Math.max(a, tail), b));
    }

    // The trace it leaves. The outline gives way to the fill, which ends as exactly the text that takes over.
    ctx.strokeStyle = mix(lime, ink, inked);
    ctx.globalAlpha = 1 - fill * fill;
    const width = tracePx(big.size);
    for (const piece of traced) {
      const { x, contours } = letters[piece.letter]!;
      if (head < piece.to) {
        ctx.lineWidth = width;
        line(between(piece, piece.from, head));
      } else {
        inLetter(x, (unit) => {
          ctx.lineWidth = width / unit;
          ctx.stroke(contours[piece.contour]!);
        });
      }
    }
    if (!fill) return;
    ctx.fillStyle = mix(ink, ink, 0);
    ctx.globalAlpha = fill;
    for (const { x, path } of letters) inLetter(x, () => ctx.fill(path, "evenodd"));
  }

  /** Moves the clock back by `ms`, as far as there is time to spare. Returns by how much. */
  function wait(ms: number): number {
    const late = Math.min(spare, Math.max(0, ms));
    spare -= late;
    began += late;
    return late;
  }

  function tick() {
    frame = 0;
    if (stopped) return;
    let at = performance.now() - began;
    if (phase === "waiting" && (mark || adopt()) && fontReady) {
      phase = "drawing";
      at -= wait(at - INTRO_TIMES.thread);
      threadFrom = Math.max(INTRO_TIMES.thread, at);
      last = at;
      place();
      prepare();
      stage.veil.after(canvas);
      stage.ready();
    }
    if (phase === "drawing") {
      at -= wait(at - last - FRAME_MS);
      last = at;
      draw(at);
      if (at >= INTRO_TIMES.filled) return travel();
    }
    frame = requestAnimationFrame(tick);
  }

  /** The canvas gives way to the real text, in the same place and in the same frame, and that text leaves for the header. */
  function travel() {
    phase = "travelling";
    place();
    canvas.remove();
    const timing = { duration: INTRO_TIMES.end - INTRO_TIMES.filled, easing: TRAVEL_EASE };
    traveller.style.zIndex = "1";
    stage.veil.style.opacity = "0";
    // "add" (to no transform at all, so the same movement) has the browser draw the text anew at every
    // size. Otherwise it shrinks one big picture of it, which turns ragged just before the header.
    const move = traveller.animate([{ transform: big.transform }, { transform: "none" }], { ...timing, composite: "add" });
    moves = [move, stage.veil.animate([{ opacity: 1 }, { opacity: 0 }], timing)];
    move.onfinish = stage.finish;
  }

  function fit() {
    if (phase === "waiting") return;
    place();
    if (phase === "drawing") prepare();
  }

  window.addEventListener("resize", fit);
  frame = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", fit);
    // On Skip the wordmark goes straight to the header; the overlay fades on from where it is.
    const [move, fade] = moves;
    if (move) move.onfinish = null;
    move?.cancel();
    fade?.pause();
  };
}
