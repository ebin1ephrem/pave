import cohort from "@/site/assets/product/cohort.webp";
import profile from "@/site/assets/product/profile.webp";
import startup from "@/site/assets/product/startup.webp";
import { SCREEN_ALT } from "@/site/data/pages-copy";
import { SCREENS_MODE_ATTR, useScreensMotion } from "@/site/motion/screens-motion";

/**
 * Three screens of the product on the Product page: the cohort, one startup and a page of a profile, all with
 * sample data. The finished frame, a fanned stack with the last one in front, is the markup and CSS themselves
 * (src/site/page-scenes.css, "Screens"); src/site/motion/screens-motion.tsx slides them in to it. On phones they
 * stand one under another. The shadow is an element of its own beside the picture.
 */
export const SCREENS = [
  { name: "cohort", src: cohort, width: 943, height: 953 },
  { name: "startup", src: startup, width: 942, height: 724 },
  { name: "profile", src: profile, width: 1240, height: 800 },
] as const;

export function Screens() {
  const { root, mode } = useScreensMotion();
  return (
    <section ref={root} className="screens" {...{ [SCREENS_MODE_ATTR]: mode }}>
      <div className="screens-stage page-shell" data-scene-stage="">
        <div className="screens-view">
          {SCREENS.map(({ name, src, width, height }) => (
            <div key={name} className="screens-card" data-screen={name}>
              <span aria-hidden="true" className="screens-shadow" />
              <img src={src} width={width} height={height} alt={SCREEN_ALT[name]} loading="lazy" decoding="async" className="screens-picture" />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="screens-reserve" />
    </section>
  );
}
