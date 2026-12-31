import { ArrowRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { DIMENSIONS } from "../../../framework/schema";
import { SHOW_FOOTER_PROFILE } from "@/site/config";
import { FOOTER_CHOOSER_LABEL, FOOTER_ROLES, type FooterRoleId } from "@/site/data/footer-copy";
import { FooterQuestionForm } from "./footer-question";
import { CHART, EMPTY_PROFILE, FILLED, HEX, HEX_POINTS, NAME, PIPS, RINGS, STAGES, TILES, type Profile, fillShape, place, ringPoints, withStage } from "./footer-start-geometry";

/**
 * The top of the home page's footer: where the page's end becomes a start.
 *
 * - Nine tiles, a cohort. As they come on screen eight fill, one after another; the ninth stays open: it is the
 *   visitor's place, and leads where "Book a demo" does.
 * - The two buttons, together.
 * - Behind SHOW_FOOTER_PROFILE (off): who the visitor is, and a profile they can draw by setting each dimension.
 *
 * All motion is CSS (index.css, "The footer's start"); this only says when the tiles are first seen and whether
 * they are on screen. What a visitor chooses stays in this component until the page is left: it is not kept
 * anywhere, and goes nowhere.
 */
export function FooterStart({ defaultRole = null, defaultProfile = EMPTY_PROFILE }: { /** For tests. */ defaultRole?: FooterRoleId | null; /** For tests. */ defaultProfile?: Profile }) {
  const [role, setRole] = useState(defaultRole);
  const primary = SHOW_FOOTER_PROFILE ? FOOTER_ROLES.find((r) => r.id === role)?.primary : undefined;
  return (
    <div className="footer-start" data-primary={primary}>
      <Tiles />
      {SHOW_FOOTER_PROFILE ? <Chooser role={role} onChoose={setRole} /> : null}
      <div className="footer-actions">
        <Button asChild variant="accent" size="lg">
          <Link to="/demo" data-action="book">
            Book a demo <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        <FooterQuestionForm />
      </div>
      {SHOW_FOOTER_PROFILE && role ? <ProfileDrawer defaultProfile={defaultProfile} /> : null}
    </div>
  );
}

const Hexagon = ({ filled = false }: { filled?: boolean }) => (
  <svg viewBox={`0 0 ${HEX.width} ${HEX.height}`} className="footer-hex" aria-hidden="true" focusable="false">
    <polygon className="footer-hex-line" points={HEX_POINTS} />
    {filled ? <polygon className="footer-hex-fill" points={HEX_POINTS} /> : null}
  </svg>
);

function Tiles() {
  const row = useRef<HTMLDivElement>(null);
  const [arrived, setArrived] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!row.current || typeof IntersectionObserver === "undefined") {
      setArrived(true);
      return;
    }
    const watch = new IntersectionObserver(
      ([entry]) => {
        setSeen(entry!.isIntersecting);
        if (entry!.intersectionRatio >= 0.6) setArrived(true);
      },
      { threshold: [0, 0.6] },
    );
    watch.observe(row.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={row} className="footer-tiles" data-arrived={arrived ? "" : undefined} data-seen={seen ? "" : undefined}>
      {Array.from({ length: TILES }, (_, i) =>
        i < FILLED ? (
          <span key={i} aria-hidden="true" className="footer-tile" style={{ "--i": i } as CSSProperties}>
            <Hexagon filled />
          </span>
        ) : (
          <Link key={i} to="/demo" aria-label="Book a demo" className="footer-tile footer-tile-open">
            <Hexagon filled />
          </Link>
        ),
      )}
    </div>
  );
}

function Chooser({ role, onChoose }: { role: FooterRoleId | null; onChoose: (role: FooterRoleId) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={FOOTER_CHOOSER_LABEL} className="footer-chooser">
      {FOOTER_ROLES.map((r) => (
        <label key={r.id} className="footer-chip">
          <input type="radio" className="sr-only" name={name} value={r.id} checked={role === r.id} onChange={() => onChoose(r.id)} />
          {r.label}
        </label>
      ))}
    </div>
  );
}

/** Numbers only, no stage wording: pending Ebin. */
function ProfileDrawer({ defaultProfile }: { defaultProfile: Profile }) {
  const [profile, setProfile] = useState(defaultProfile);
  const id = useId();
  return (
    <div className="footer-profile">
      {/* A picture of the rows beside it, which say the same in words and numbers. */}
      <div aria-hidden="true" className="footer-chart">
        <div className="footer-chart-fill" style={{ clipPath: fillShape(profile) }} />
        <svg viewBox={`0 0 ${CHART} ${CHART}`} focusable="false">
          {RINGS.map((ring) => (
            <polygon key={ring} points={ringPoints(ring)} />
          ))}
          {DIMENSIONS.map((d, i) => {
            const [end, name] = [place(i, STAGES), place(i, NAME)];
            // A name of two words stands on two lines, as on the site's other profiles.
            const lines = d.name.split(" ");
            return (
              <g key={d.code}>
                <line x1={CHART / 2} y1={CHART / 2} x2={end.x} y2={end.y} />
                <text x={name.x} y={name.y} textAnchor="middle" dominantBaseline="middle">
                  {lines.map((line, n) => (
                    <tspan key={line} x={name.x} dy={lines.length < 2 ? undefined : n ? "1.2em" : "-0.6em"}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="footer-rows">
        {DIMENSIONS.map((d, i) => (
          <div key={d.code} role="radiogroup" aria-labelledby={`${id}-${d.code}`} className="footer-row">
            <span id={`${id}-${d.code}`} className="footer-row-name">
              {d.name}
            </span>
            <div className="footer-pips">
              {PIPS.map((stage) => (
                <label key={stage} className="footer-pip" data-on={stage <= profile[i]! ? "" : undefined}>
                  <input type="radio" className="sr-only" name={`${id}-${d.code}`} value={stage} checked={profile[i] === stage} onChange={() => setProfile((p) => withStage(p, i, stage))} />
                  <Hexagon />
                  <span>{stage}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
