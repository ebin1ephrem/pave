/**
 * Draws the dots of the Who it's for page (src/site/components/shape-dots-geometry.ts) on a canvas: hexagons, two
 * thirds lime with an ink hairline and one third ink-grey, as the home page's dots.
 *
 * It has no loop and no idle motion. It draws once for each step of the scrolled timeline that sets `at`
 * (shapes-motion.tsx), and when the canvas changes size. It listens to nothing else, and stores and sends nothing.
 */
import { SHAPES, dotAt, gapAt, greyCount, shapeDotCount, shapeOf } from "@/site/components/shape-dots-geometry";
import { currentStage, pixelRatio } from "./stage";

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** A dot's width as a share of the way to its neighbour; its hairline (px) and that line's strength. */
const DOT = { share: 0.8, line: 0.6, strength: 0.35 } as const;
/** How much of the canvas a shape fills, and where its middle stands from the canvas's (share of the width). */
const FIT = { side: { width: 0.4, height: 0.78, off: 0.27 }, portrait: { width: 0.86, height: 0.92, off: 0 } } as const;
/** The texts take turns left and right, and the shape stands on the other side. */
const SIDES = SHAPES.map((_, i) => (i % 2 ? -1 : 1));

export interface ShapeDrawing {
  /** 0 at the first shape, 1 at the second and so on. Setting it draws. */
  at: number;
  stop(): void;
}

export function drawShapes(canvas: HTMLCanvasElement, start: number, layout: "side" | "portrait"): ShapeDrawing | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const [soft, ink, lime] = [token("--color-ink-soft"), token("--color-ink"), token("--color-accent")];
  const fit = FIT[layout];
  let [width, height, at] = [0, 0, start];
  let count = 0;

  const paint = () => {
    ctx.clearRect(0, 0, width, height);
    const size = Math.min(width * fit.width, height * fit.height);
    const radius = (gapAt(at, count) * size * DOT.share) / 2;
    const grey = greyCount(count);
    const trace = (from: number, to: number) => {
      ctx.beginPath();
      for (let i = from; i < to; i++) {
        const dot = dotAt(i, at, count, SIDES);
        const [x, y] = [width * (0.5 + dot.side * fit.off) + dot.x * size, height / 2 + dot.y * size];
        ctx.moveTo(x, y - radius);
        for (let k = 1; k < 6; k++) ctx.lineTo(x + radius * Math.sin((k * Math.PI) / 3), y - radius * Math.cos((k * Math.PI) / 3));
        ctx.closePath();
      }
    };
    trace(0, grey);
    ctx.fillStyle = soft;
    ctx.fill();
    trace(grey, count);
    ctx.fillStyle = lime;
    ctx.fill();
    ctx.lineWidth = DOT.line;
    ctx.strokeStyle = ink;
    ctx.globalAlpha = DOT.strength;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const measure = () => {
    const box = canvas.getBoundingClientRect();
    [width, height] = [box.width, box.height];
    const { touch } = currentStage();
    const ratio = pixelRatio(width, height, touch, window.devicePixelRatio);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    count = shapeDotCount(window.innerWidth, touch);
    paint();
  };
  // Made ready now, not on the way to them.
  SHAPES.forEach((_, i) => shapeOf(i, shapeDotCount(window.innerWidth, currentStage().touch)));
  measure();
  const resize = new ResizeObserver(measure);
  resize.observe(canvas);
  return {
    get at() {
      return at;
    },
    set at(next: number) {
      if (next === at) return;
      at = next;
      paint();
    },
    stop: () => resize.disconnect(),
  };
}
