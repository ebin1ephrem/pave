import { useEffect, useLayoutEffect, useState } from "react";

/**
 * Whether the public site's scroll motion may run (src/site/motion). Off under reduced motion, and,
 * when asked, on touch screens and other coarse pointers. Off on the server; in the browser the
 * first check runs before paint, so a heading never shows plain and then switches.
 */

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** A touch screen or other coarse pointer, or no hover at all. */
export const COARSE_POINTER_QUERY = "(pointer: coarse), (hover: none)";

export interface MotionOptions {
  /** Also switch motion off on touch screens and other coarse pointers. */
  disableOnCoarse?: boolean;
}

/** The rule itself, free of the browser so it can be tested. */
export function motionAllowed(settings: { reduced: boolean; coarse: boolean }, { disableOnCoarse = false }: MotionOptions = {}): boolean {
  if (settings.reduced) return false;
  return !(disableOnCoarse && settings.coarse);
}

type MatchMedia = (query: string) => Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">;

/** Reads both settings and calls back whenever either changes. Returns the clean-up. */
export function watchMotion(matchMedia: MatchMedia, options: MotionOptions, onChange: (enabled: boolean) => void): () => void {
  const reduced = matchMedia(REDUCED_MOTION_QUERY);
  const coarse = matchMedia(COARSE_POINTER_QUERY);
  const update = () => onChange(motionAllowed({ reduced: reduced.matches, coarse: coarse.matches }, options));
  update();
  reduced.addEventListener("change", update);
  coarse.addEventListener("change", update);
  return () => {
    reduced.removeEventListener("change", update);
    coarse.removeEventListener("change", update);
  };
}

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useMotion({ disableOnCoarse = false }: MotionOptions = {}): { enabled: boolean } {
  const [enabled, setEnabled] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    return watchMotion((q) => window.matchMedia(q), { disableOnCoarse }, setEnabled);
  }, [disableOnCoarse]);
  return { enabled };
}
