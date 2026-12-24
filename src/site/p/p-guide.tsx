import { Suspense, lazy, useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { useLocation } from "react-router-dom";
import { loadGsap } from "@/site/motion/gsap-loader";
import { useMotion } from "@/site/motion/use-motion";
import { beatsFor } from "./beats";
import type { PRig } from "./p-character";
import type { PTimeline } from "./p-motion";

/**
 * P, the public home page's guide. This file is the small part that ships with the public layout: it
 * decides whether P is shown at all, and only then loads P (p-stage.tsx, its own chunk) and GSAP (the
 * shared lazy chunk). P is not shown with reduced motion, on touch screens and other coarse pointers,
 * below 768px wide, on pages without beats, or after "Hide P" (until the page reloads: held in memory
 * only, never stored). The page itself carries everything P says.
 */
export const P_WIDE_QUERY = "(min-width: 768px)";

const PStage = lazy(() => import("./p-stage"));

/** The rule, free of the browser so it can be tested. */
export function pShown({ motion, wide, beats, hidden }: { motion: boolean; wide: boolean; beats: number; hidden: boolean }): boolean {
  return motion && wide && beats > 0 && !hidden;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export function PGuide() {
  const { enabled } = useMotion({ disableOnCoarse: true });
  const wide = useMediaQuery(P_WIDE_QUERY);
  const { pathname } = useLocation();
  // In memory only: hidden until the page reloads.
  const [hidden, setHidden] = useState(false);
  const beats = beatsFor(pathname);
  if (!pShown({ motion: enabled, wide, beats: beats.length, hidden })) return null;
  return (
    <Suspense fallback={null}>
      <PStage key={pathname} beats={beats} onHide={() => setHidden(true)} />
    </Suspense>
  );
}

/* The rig, shared with sections that want their own choreography (usePBeat). */
let sharedRig: PRig | null = null;
const listeners = new Set<() => void>();
export function setPRig(rig: PRig | null) {
  sharedRig = rig;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * For a section that wants its own choreography: builds a timeline on P's rig, scrubbed while the
 * section scrolls through `start` to `end`. Does nothing while P is not shown. Use the helpers in
 * p-motion.ts (addPose, addTalk, addStory and so on) inside `build`; keep `build` stable (define it
 * outside the component or memoise it).
 */
export function usePBeat(trigger: RefObject<HTMLElement>, build: (tl: PTimeline, rig: PRig) => void, range: { start?: string; end?: string } = {}) {
  const rig = useSyncExternalStore(subscribe, () => sharedRig, () => null);
  const { start = "top 60%", end = "bottom 60%" } = range;
  useEffect(() => {
    const el = trigger.current;
    if (!rig || !el) return;
    let cancelled = false;
    let undo: (() => void) | undefined;
    void loadGsap().then(({ gsap }) => {
      if (cancelled) return;
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start, end, scrub: true } });
      build(tl, rig);
      undo = () => {
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    }, () => undefined);
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [rig, trigger, build, start, end]);
}
