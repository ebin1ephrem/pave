import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { PLATES_MODE_ATTR, usePlatesMotion } from "@/site/motion/plates-motion";

/**
 * The Pricing page's four blocks as wide hexagonal glass plates, one behind another, that fan apart a little as
 * the page scrolls (src/site/motion/plates-motion.tsx). The Price plate is dark, nearer and higher. Every word is
 * ordinary text on the plate; only the plate's own shapes, behind it, are decoration. The plates' places and
 * their way apart are in src/site/page-scenes.css, "Plates".
 */
export type PlateName = "price" | "included" | "volume" | "pilot";

export function PricePlates({ children }: { children: ReactNode }) {
  const { root, mode } = usePlatesMotion();
  return (
    <div ref={root} className="plates" {...{ [PLATES_MODE_ATTR]: mode }}>
      <div className="plates-view" data-scene-stage="">
        {children}
      </div>
    </div>
  );
}

export function Plate({ name, children }: { name: PlateName; children: ReactNode }) {
  return (
    <div className="plate" data-plate={name}>
      <div className="plate-lift">
        <span aria-hidden="true" className="plate-shadow" />
        <span aria-hidden="true" className="plate-under" />
        <span aria-hidden="true" className="plate-glass" />
        <div className={cn("plate-words", name === "price" && "on-dark text-on-dark")}>{children}</div>
      </div>
    </div>
  );
}
