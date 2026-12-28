import { useSyncExternalStore } from "react";
import { COARSE_POINTER_QUERY } from "./use-motion";

/**
 * How the home page's pinned sections stand in this window: one answer for all of them.
 *
 * - `fits`: false only in the extreme cases (FLOOR), where each section shows its finished, still version.
 * - `layout`: "side" is the text beside the scene; "portrait" is the scene on top and the text below it.
 * - `held`: "gsap" is ScrollTrigger's pin (a mouse and a wide window). Everywhere else the stage is held by CSS
 *   (position: sticky, home-touch.css) inside its own section, whose reserve is how long it is held: the browser
 *   scrolls it itself, so it cannot jitter behind a fast swipe, and nothing moves when it is let go.
 *
 * Phones change their window's height as the address bar comes and goes. So on touch the height is the small
 * viewport's, measured once and again only when the width changes (the phone was turned): never on that resize.
 */
export const FLOOR = { width: 320, height: 480 } as const;
/** The smallest window the side-by-side stages are known to fit. */
export const SIDE = { width: 1024, height: 700 } as const;
/** Where a stage held by CSS stands (px): the floating header ends at 74 (--stage-top in home-touch.css). */
export const STAGE_TOP = 88;
/** No canvas is drawn with more pixels than this on touch. */
export const MAX_PIXELS = 4_000_000;
export const MAX_DPR = 2;

export interface Stage {
  fits: boolean;
  layout: "side" | "portrait";
  held: "gsap" | "sticky";
  touch: boolean;
  /** Touch only: the small viewport's height, and the large one's, which a fixed canvas has to cover (px). */
  height: number | null;
  full: number | null;
}

export function stageFor({ width, height, full = height, touch }: { width: number; height: number; full?: number; touch: boolean }): Stage {
  const layout = width >= SIDE.width && height >= SIDE.height ? "side" : "portrait";
  return {
    fits: width >= FLOOR.width && height >= FLOOR.height,
    layout,
    held: touch || layout === "portrait" ? "sticky" : "gsap",
    touch,
    height: touch ? height : null,
    full: touch ? Math.max(height, full) : null,
  };
}

/** A canvas's pixels per CSS pixel. */
export function pixelRatio(width: number, height: number, touch: boolean, device: number): number {
  const ratio = Math.min(MAX_DPR, device || 1);
  return touch ? Math.min(ratio, Math.sqrt(MAX_PIXELS / Math.max(1, width * height))) : ratio;
}

/** How much of a portrait stage its scene takes: 55%, less on a very short one, so the text below always has
 *  TEXT_ROOM (--scene in home-touch.css). */
export const TEXT_ROOM = 285;
export const sceneHeight = (stage: number): number => Math.max(0.44 * stage, Math.min(0.55 * stage, stage - TEXT_ROOM));

const SERVER: Stage = { fits: false, layout: "side", held: "gsap", touch: false, height: null, full: null };
let current: Stage | null = null;
let lastWidth = 0;
const listeners = new Set<() => void>();

/** The height of a CSS length, or the window's where the browser does not know the unit. */
function heightOf(length: string): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;top:0;width:0;height:${length};visibility:hidden;pointer-events:none`;
  document.documentElement.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height || window.innerHeight;
}

/** Reads the window again. On touch a change of height alone is the address bar, and is let pass. */
function read(): Stage {
  const touch = window.matchMedia(COARSE_POINTER_QUERY).matches;
  const width = window.innerWidth;
  if (current && touch && current.touch && width === lastWidth) return current;
  lastWidth = width;
  const next = stageFor(touch ? { width, height: heightOf("100svh"), full: heightOf("100lvh"), touch } : { width, height: window.innerHeight, touch });
  if (!current || (Object.keys(next) as (keyof Stage)[]).some((key) => next[key] !== current![key])) current = next;
  return current;
}

const update = () => {
  const before = current;
  if (read() !== before) for (const tell of listeners) tell();
};

export function currentStage(): Stage {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return SERVER;
  return current ?? read();
}

function subscribe(tell: () => void): () => void {
  if (!listeners.size) {
    window.addEventListener("resize", update);
    window.matchMedia?.(COARSE_POINTER_QUERY).addEventListener("change", update);
  }
  listeners.add(tell);
  // The window may have changed while nothing was listening.
  update();
  return () => {
    listeners.delete(tell);
    if (listeners.size) return;
    window.removeEventListener("resize", update);
    window.matchMedia?.(COARSE_POINTER_QUERY).removeEventListener("change", update);
  };
}

export const useStage = (): Stage => useSyncExternalStore(subscribe, currentStage, () => SERVER);

/** The window's height as the stages count it (px). */
export const screenHeight = (): number => currentStage().height ?? window.innerHeight;
/** The words that stand before a portrait stage, inside its section but not held (px); 0 where there are none. */
export const introHeight = (section: Element): number => section.querySelector<HTMLElement>("[data-stage-intro]")?.offsetHeight ?? 0;
interface Rendered {
  duration(): number;
  render(time: number, suppressEvents?: boolean, force?: boolean): unknown;
}
/** Shows a story's first frame while its stage is still on its way up. ScrollTrigger does the same for a stage it
 *  pins itself, on every refresh: to the end and back, so that what is set at the very start applies. */
export const showStart =
  (held: Stage["held"], story: () => Rendered) =>
  (self: { progress: number }): void => {
    if (held === "gsap" || self.progress > 0) return;
    const timeline = story();
    timeline.render(timeline.duration(), true, true);
    timeline.render(0, true, true);
  };
/** Set on a stage held by CSS once its timeline is there, as the pin spacer tells for the others (scroll-restore.ts). */
export const READY_ATTR = "data-stage-ready";
