import { useEffect, useRef } from "react";
import { useMotion } from "@/site/motion/use-motion";

/**
 * The home hero's background: one decorative canvas behind the words, with thin hexagonal slabs
 * drifting across it. This file only hosts it. The drawing (src/site/motion/hero-flow.ts) is a chunk of
 * its own, fetched once the page has painted and the browser is idle; until then, or if it never
 * arrives, the hero is its words on the plain page.
 */

/** A mouse or trackpad: the only devices the slabs answer. */
export const HERO_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
/** The longest the page waits for an idle moment before fetching the drawing. */
const IDLE_TIMEOUT_MS = 1500;

/** Runs once the browser is idle (or after the timeout; browsers without idle callbacks wait a moment). */
export function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 200);
  return () => window.clearTimeout(id);
}

export function HeroField() {
  const { enabled: motion } = useMotion();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    const cancelIdle = whenIdle(() => {
      import("@/site/motion/hero-flow")
        .then(({ startHeroFlow }) => {
          const el = canvas.current;
          const hero = el?.parentElement;
          if (cancelled || !el || !hero) return;
          stop = startHeroFlow(el, hero, { motion, pointer: window.matchMedia(HERO_POINTER_QUERY).matches });
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      cancelIdle();
      stop?.();
    };
  }, [motion]);

  return <canvas ref={canvas} aria-hidden="true" className="hero-field" data-hero-field="" />;
}
