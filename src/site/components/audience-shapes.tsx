import type { ReactNode } from "react";
import { SHAPES_MODE_ATTR, useShapesMotion } from "@/site/motion/shapes-motion";

/**
 * The four audiences on the Who it's for page, each with its own shape made of dots: the home page's honeycomb,
 * lightbulb, graduation cap and columned hall. With motion one held canvas goes from shape to shape as the texts
 * pass, the texts taking turns left and right of it (under it on phones). Without, each text has its shape
 * beside it. The canvases are decoration, hidden from assistive technology. Styles: src/site/page-scenes.css, "Shapes".
 */
export interface Audience {
  id: string;
  text: ReactNode;
}

export function AudienceShapes({ audiences }: { audiences: readonly Audience[] }) {
  const { root, mode } = useShapesMotion();
  const held = mode === "pin";
  return (
    <div ref={root} className="shapes" {...{ [SHAPES_MODE_ATTR]: mode }}>
      {held && (
        <div aria-hidden="true" className="shapes-stage" data-scene-stage="">
          <canvas className="shapes-canvas" data-shapes-canvas="" />
        </div>
      )}
      <div className="shapes-texts">
        {audiences.map(({ id, text }, i) => (
          <article key={id} id={id} className="shapes-text" data-scene-text="">
            {held ? null : <canvas aria-hidden="true" className="shapes-still" data-shape-still={i} />}
            <div className="shapes-words">{text}</div>
          </article>
        ))}
      </div>
    </div>
  );
}
