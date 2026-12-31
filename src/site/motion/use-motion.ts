import { useEffect, useLayoutEffect, useState } from "react";

/**
 * Whether the public site's scroll motion may run (src/site/motion). Off under reduced motion, on every
 * kind of device alike. Off on the server; in the browser the
 * first check runs before paint, so a heading never shows plain and then switches.
 */

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** A touch screen or other coarse pointer, or no hover at all. */
export const COARSE_POINTER_QUERY = "(pointer: coarse), (hover: none)";


type MatchMedia = (query: string) => Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">;

/** Reads the setting and calls back whenever it changes. Returns the clean-up. */
export function watchMotion(matchMedia: MatchMedia, onChange: (enabled: boolean) => void): () => void {
  const reduced = matchMedia(REDUCED_MOTION_QUERY);
  const update = () => onChange(!reduced.matches);
  update();
  reduced.addEventListener("change", update);
  return () => reduced.removeEventListener("change", update);
}

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useMotion(): { enabled: boolean } {
  const [enabled, setEnabled] = useState(false);
  useBeforePaint(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    return watchMotion((q) => window.matchMedia(q), setEnabled);
  }, []);
  return { enabled };
}
