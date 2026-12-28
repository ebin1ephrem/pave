import { Link } from "react-router-dom";
import { useSectorMotion } from "@/site/motion/sector-motion";
import { SectorDrawing, type Sector } from "./sector-drawings";

/**
 * The four kinds of program, one large card each: its words on one side and its drawing on the other, the
 * sides changing card by card (in portrait the drawing is on top). With motion each card stays below the header (position:
 * sticky) while the next one scrolls up over it, and its drawing is put together as it arrives
 * (src/site/motion/sector-motion.tsx). Otherwise the cards follow one another, drawings finished and still.
 */
export interface SectorCard {
  title: string;
  body: string;
  anchor: Sector;
}

export function SectorCards({ cards }: { cards: readonly SectorCard[] }) {
  const { root, mode } = useSectorMotion();
  return (
    <div ref={root} className="sectors" data-sectors-mode={mode}>
      {cards.map(({ title, body, anchor }) => (
        <div key={anchor} className="sector-slot">
          {/* Marks where the card itself starts on the page: a card that is stuck is somewhere else. */}
          <span aria-hidden="true" data-sector-mark="" />
          <Link to={`/who-its-for#${anchor}`} className="sector-card" data-sector-card="">
            <span className="sector-words">
              <h3 className="sector-title">{title}</h3>
              <p className="sector-copy">{body}</p>
            </span>
            <SectorDrawing sector={anchor} />
          </Link>
        </div>
      ))}
    </div>
  );
}
