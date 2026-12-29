import { useEffect, useRef } from "react";
import { useMotion } from "@/site/motion/use-motion";
import { whenIdle } from "./hero-field";

/**
 * Approved exception: drifting slabs behind page titles (pending Ebin)
 *
 * A slim band of the home hero's glass slabs behind the title of every other public page. It is the hero's
 * own drawing (src/site/motion/hero-flow.ts) in its band mode, fetched the same way: a chunk of its own, once
 * the browser is idle. It never answers the pointer, on any device. Under reduced motion it is one still
 * picture. It takes no room in the page, so it never moves the words or the place Back returns to.
 */
export function SlabBand({ size = "page" }: { size?: "page" | "legal" }) {
  const { enabled: motion } = useMotion();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    const cancelIdle = whenIdle(() => {
      import("@/site/motion/hero-flow")
        .then(({ startHeroFlow }) => {
          const el = canvas.current;
          const band = el?.parentElement;
          const words = band?.closest("header");
          if (cancelled || !el || !band || !words) return;
          stop = startHeroFlow(el, band, { motion, pointer: false, band: { words } });
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      cancelIdle();
      stop?.();
    };
  }, [motion]);

  return (
    <div aria-hidden="true" className="slab-band" data-slab-band={size}>
      <canvas ref={canvas} className="hero-field" />
    </div>
  );
}
