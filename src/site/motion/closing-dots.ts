/**
 * Approved exception: idle drift of the dots behind the questions and of the closing card's dots (pending Ebin)
 *
 * The second stretch of the home page's layer of dots (problem-dots-loop.ts runs the frames and owns the
 * canvas; this only draws): ink dots behind the questions, which gather into a hexagon, and the closing card's
 * own dots, which fly apart until the view goes into one of them. Shapes are in closing-geometry.ts; everything
 * but the drift, about a pixel, follows from the values the scroll timelines move (closing-passage.ts).
 *
 * It listens to nothing, stores nothing and sends nothing. The frames run only while its stretch of the page
 * is on screen and the tab is visible.
 */
import { closing } from "@/site/components/closing-passage";
import { CARD_STEP, COVER, STEP, makeCardDots, makeField, zoomTo, type CardDots } from "@/site/components/closing-geometry";
import { wobble } from "@/site/components/problem-dots-geometry";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
/** Dots set off one after another over a third of the way. */
const SPREAD = 0.34;
const through = (at: number, stagger: number) => smooth((at - stagger * SPREAD) / (1 - SPREAD));
/** Beside the questions' text dots fade to this share, over this distance (px). */
const BY_TEXT = { share: 0.1, edge: 34 } as const;

type Box = { left: number; top: number; right: number; bottom: number };

export function closingLayer() {
  const field = makeField();
  let card: CardDots | null = null;
  let size = "";
  let [width, height] = [0, 0];
  /** The questions' text, from their section's top; and how far that travels over `ride` (px). */
  let words: Box[] = [];
  let travel = 0;

  function measure(w: number, h: number) {
    [width, height] = [w, h];
    const questions = document.querySelector<HTMLElement>("[data-questions]");
    const section = document.querySelector<HTMLElement>("[data-closing-mode]");
    const body = document.querySelector<HTMLElement>("[data-closing-card]");
    if (!questions || !section || !body) return;
    const top = questions.getBoundingClientRect().top;
    travel = section.getBoundingClientRect().top - top + h;
    words = Array.from(questions.querySelectorAll("h3, a, summary, details[open] > p")).map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top - top, bottom: r.bottom - top };
    });
    const now = `${body.offsetWidth}x${body.offsetHeight}`;
    if (now !== size) card = makeCardDots(body.offsetWidth, body.offsetHeight);
    size = now;
  }

  /** The dots behind the questions, and the hexagon. */
  function drawField(ctx: CanvasRenderingContext2D, clock: number) {
    const { ride, show, gather, merge, gone } = closing;
    const top = height - ride * travel;
    const cover = COVER(STEP);
    for (let i = 0; i < field.count; i++) {
      const on = through(gather, field.stagger[i]!);
      const free = 1 - on;
      const sway = free * Math.sin(on * Math.PI) * 60;
      const x0 = field.rest[i * 2]! * width;
      const y0 = field.rest[i * 2 + 1]! * height;
      const x = x0 + (width / 2 + field.hexagon[i * 2]! - x0) * on + (y0 > height / 2 ? sway : -sway) + (1 - merge) * wobble(field.phase[i * 2]!, clock);
      const y = y0 + (height / 2 + field.hexagon[i * 2 + 1]! - y0) * on + (1 - merge) * wobble(field.phase[i * 2 + 1]!, clock);
      let alpha = (field.alpha[i]! + (1 - field.alpha[i]!) * on) * smooth(show) * (1 - gone);
      for (const b of words) {
        const gap = Math.max(b.left - x, x - b.right, b.top + top - y, y - b.bottom - top) / BY_TEXT.edge;
        if (gap < 1) alpha *= BY_TEXT.share + (1 - BY_TEXT.share) * Math.max(0, gap);
      }
      if (alpha < 0.02) continue;
      const loose = field.radius[i]! + (2.6 - field.radius[i]!) * on;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, loose + (cover - loose) * smooth(merge), 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  /** The card's dots, flying apart, and the way into one of them. */
  function drawCard(ctx: CanvasRenderingContext2D, dots: CardDots, clock: number) {
    const { swell, burst, zoom } = closing;
    const reach = Math.hypot(width, height) / 2;
    const grow = Math.exp(Math.log(zoomTo(reach)) * zoom);
    const cover = 5 + (COVER(CARD_STEP) - 5) * swell;
    const [sx, sy] = [dots.places[dots.star * 2]!, dots.places[dots.star * 2 + 1]!];
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let i = 0; i < dots.count; i++) {
      const out = through(burst, i === dots.star ? 0 : dots.stagger[i]!);
      const drift = i === dots.star ? 0 : out;
      const px = dots.places[i * 2]! + (dots.flown[i * 2]! - dots.places[i * 2]!) * out + drift * wobble(dots.phase[i * 2]!, clock);
      const py = dots.places[i * 2 + 1]! + (dots.flown[i * 2 + 1]! - dots.places[i * 2 + 1]!) * out + drift * wobble(dots.phase[i * 2 + 1]!, clock);
      // The view goes into the one dot while it slides to the very middle.
      const x = width / 2 + sx * (1 - zoom) + (px - sx) * grow;
      const y = height / 2 + sy * (1 - zoom) + (py - sy) * grow;
      const r = (cover + (dots.radius[i]! - cover) * smooth(out * 1.6)) * grow;
      if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) continue;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 2 * Math.PI);
    }
    ctx.fill();
  }

  return {
    state: closing,
    measure,
    draw(canvas: HTMLCanvasElement, clock: number) {
      const ctx = canvas.getContext("2d");
      if (!ctx || !width) return;
      const ratio = canvas.width / width;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-ink").trim();
      // The whole window, in the footer's own ink: nothing shows where the two meet.
      if (closing.full || closing.zoom >= 1) return ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (closing.gone < 1) drawField(ctx, clock);
      else if (closing.swell > 0 && card) drawCard(ctx, card, clock);
    },
  };
}
