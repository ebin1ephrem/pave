import { SHOW_INTRO } from "@/site/config";
import { REDUCED_MOTION_QUERY } from "./use-motion";

/**
 * The landing intro's start, called by src/main.tsx before React renders. It decides whether the intro
 * plays, covers the empty page with the white overlay and its Skip button, and fetches the drawing
 * (intro-play.ts, a chunk of its own). Running before the first render, it leaves no moment at which
 * the hero could show first, without an inline script.
 *
 * It also owns every way out, so the page is always revealed: the end of the intro, Skip and Escape, a
 * drawing that is not ready in time (its font or its chunk), and the failsafe.
 *
 * It plays each time the document loads at the home page, a refresh included. Coming to the home page
 * by a link inside the site loads no document, so nothing plays then; nor when Back or Forward is what
 * loads it. Nothing is stored or sent.
 */

/** The drawing has to start by now, or the page is shown without the intro. */
export const READY_BY_MS = 1500;
/** Whatever happens, the page is shown by now; the intro itself is over a second before. */
export const FAILSAFE_MS = 5000;
export const SKIP_FADE_MS = 250;

/** What the drawing works with. */
export interface IntroStage {
  /** When the intro began, on performance.now()'s clock. */
  began: number;
  host: HTMLElement;
  veil: HTMLElement;
  /** The drawing has started. */
  ready(): void;
  /** Removes the overlay and hands the page over. */
  finish(): void;
}
type Play = (stage: IntroStage) => () => void;

export function bootIntro(load: () => Promise<{ playIntro: Play }> = () => import("./intro-play")): void {
  if (!SHOW_INTRO) return;
  if (window.location.pathname !== "/" || window.matchMedia(REDUCED_MOTION_QUERY).matches) return;
  const [visit] = performance.getEntriesByType?.("navigation") ?? [];
  if ((visit as PerformanceNavigationTiming | undefined)?.type === "back_forward") return;

  const html = document.documentElement;
  const page = document.getElementById("root")!;
  const host = document.createElement("div");
  const veil = document.createElement("div");
  const skip = document.createElement("button");
  const timers: ReturnType<typeof setTimeout>[] = [];
  let stop = () => {};
  let over = false;
  let leaving = false;

  const halt = () => {
    const now = stop;
    stop = () => {};
    now();
  };
  const finish = () => {
    if (over) return;
    over = true;
    timers.forEach(clearTimeout);
    document.removeEventListener("keydown", onKey);
    delete html.dataset.intro;
    page.inert = false;
    host.remove();
    halt();
  };
  /** Skip: straight to the end state, under a quick fade. */
  const leave = () => {
    if (over || leaving) return;
    leaving = true;
    try {
      halt();
      html.dataset.intro = "leaving";
      host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SKIP_FADE_MS, easing: "ease-out", fill: "forwards" });
      timers.push(setTimeout(finish, SKIP_FADE_MS));
    } catch {
      finish();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") leave();
  };

  const notReady = setTimeout(finish, READY_BY_MS);
  timers.push(notReady, setTimeout(finish, FAILSAFE_MS));

  try {
    host.className = "intro";
    veil.className = "intro-veil";
    veil.setAttribute("aria-hidden", "true");
    skip.className = "intro-skip";
    skip.type = "button";
    skip.textContent = "Skip";
    skip.addEventListener("click", leave);
    document.addEventListener("keydown", onKey);
    host.append(veil, skip);
    html.dataset.intro = "on";
    page.inert = true;
    // Before the page, so Skip is the first thing the Tab key reaches.
    document.body.prepend(host);

    const stage: IntroStage = {
      began: performance.now(),
      host,
      veil,
      ready: () => clearTimeout(notReady),
      finish,
    };
    load()
      .then(({ playIntro }) => {
        if (!over && !leaving) stop = playIntro(stage);
      })
      .catch(finish);
  } catch {
    finish();
  }
}
