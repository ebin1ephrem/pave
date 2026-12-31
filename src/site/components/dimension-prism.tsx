import type { CSSProperties, ReactNode } from "react";
import { PRISM_MODE_ATTR, usePrismMotion } from "@/site/motion/prism-motion";
import { FACES, PRISM, sideOf } from "./dimension-prism-geometry";
import { Prism } from "./roadmap";

/**
 * The six dimensions on the Framework page: one large hexagonal prism (the roadmap's own, with its shading), a
 * dimension's name on each of its six sides, beside the six blocks of text. It turns with the page, so each name
 * comes to the front, edged in lime, while its text is in view (src/site/motion/prism-motion.tsx). Without motion
 * it stands still over the texts, the first name in front. It is hidden from assistive technology: its names are
 * the texts' own headings. It shows no stages. Styles: src/site/page-scenes.css, "Prism".
 */
export function DimensionPrism({ names, children }: { names: readonly string[]; children: ReactNode }) {
  const { root, mode } = usePrismMotion();
  return (
    <div ref={root} className="prism" {...{ [PRISM_MODE_ATTR]: mode }}>
      <div aria-hidden="true" className="prism-stage" data-scene-stage="">
        <div className="prism-view" data-roadmap-shaded="">
          <div className="prism-camera">
            <div className="prism-spin" data-prism-spin="">
              <div className="rp-ground" />
              <Prism r={PRISM.r} h={PRISM.h} />
              {FACES.map((i) => (
                <div key={i} className={`rp-side rp-side-${sideOf(i)} prism-face`} style={{ "--r": PRISM.r + PRISM.off, "--h": PRISM.h } as CSSProperties}>
                  <i className="prism-edge" data-prism-edge={i} />
                  <span className="prism-name">{names[i]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="prism-texts">{children}</div>
    </div>
  );
}
