import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Eyebrow } from "./primitives";
import { SlabBand } from "./slab-band";

/**
 * The top of every public page but the home page: its title, with the slab band drifting behind it.
 * Kept out of primitives.tsx, which the signed-in app also imports, so the band never reaches the app.
 */
export function PageHero({
  eyebrow,
  title,
  lede,
  actions,
  children,
  band = "page",
}: {
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** The legal pages have a lower band. */
  band?: "page" | "legal";
}) {
  return (
    // `isolate`: the band stands behind the words (z-index -1) and still in front of the page.
    <header className="relative isolate overflow-hidden border-b border-line">
      <div data-hero-words="" className="page-shell relative pt-14 pb-16 md:pt-20 md:pb-20">
        {eyebrow ? <Eyebrow className="text-[12px] text-ink-soft">{eyebrow}</Eyebrow> : null}
        <div className={cn("relative", eyebrow && "mt-3")}>
          <SlabBand size={band} />
          <h1 className="display-lg max-w-[18ch]">{title}</h1>
        </div>
        {lede ? <p className="lede mt-5 max-w-[60ch] text-ink-soft">{lede}</p> : null}
        {actions ? <div className="mt-8 flex flex-wrap gap-3">{actions}</div> : null}
        {children}
      </div>
    </header>
  );
}
