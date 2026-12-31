import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/** Each line's reveal: a short rise and fade, under 400 ms, played once. */
export const LINE_REVEAL = { durationS: 0.35, staggerS: 0.08, risePx: 14 } as const;
/** The heading's own attribute: "" once split, "pending" while an in-view heading waits for its tween. */
export const LINE_REVEAL_ATTR = "data-line-reveal";
export const PENDING = "pending";

/** Before paint in the browser; a plain effect on the server, where it never runs anyway. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Whether any part of the heading is on screen. */
export const isInViewport = (rect: { top: number; bottom: number }, viewportHeight: number) => rect.top < viewportHeight && rect.bottom > 0;

/** Words whose tops are this close (px) are on the same line. */
const LINE_TOLERANCE_PX = 4;

/** The words of a heading, in order; joined with single spaces they give back the text. */
export const splitWords = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** The line each word is on, from the words' tops on screen (read once, when the reveal is set up). */
export function lineIndexes(tops: number[], tolerance = LINE_TOLERANCE_PX): number[] {
  let line = 0;
  let lineTop = tops[0] ?? 0;
  return tops.map((top) => {
    if (Math.abs(top - lineTop) > tolerance) {
      line += 1;
      lineTop = top;
    }
    return line;
  });
}

export interface LineRevealProps {
  as?: "h1" | "h2";
  /** The whole heading, one string: what assistive technology reads and what is copied. */
  text: string;
  /** Optional closing phrase of `text`, shown with the accent bar under it (as on the home hero). */
  highlight?: string;
  className?: string;
}

/** The text before the highlighted closing phrase, and the phrase. */
export function splitHighlight(text: string, highlight?: string): { lead: string; tail: string | null } {
  const t = text.trim();
  if (!highlight || !t.endsWith(highlight.trim())) return { lead: t, tail: null };
  return { lead: t.slice(0, t.length - highlight.trim().length).trim(), tail: highlight.trim() };
}

function Highlight({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative sm:whitespace-nowrap">
      <span className="relative z-10">{children}</span>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-[0.08em] z-0 h-[0.22em] rounded-sm bg-accent" />
    </span>
  );
}

/** Each word in its own inline-block (transforms need a box); real spaces between, so the text wraps,
 * reads and copies exactly as plain text does. */
function Words({ words, first }: { words: string[]; first: number }) {
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={first + i}>
          {i > 0 ? " " : null}
          <span data-line-word="" className="inline-block">
            {w}
          </span>
        </Fragment>
      ))}
    </>
  );
}

/**
 * A heading whose lines rise and fade in, one after another, the first time it scrolls into view.
 *
 * - Motion off (reduced motion, before GSAP loads, or if it fails): plain text, nothing split.
 * - Motion on: the words are wrapped so they can move, and grouped into lines by where they sit on
 *   screen. The heading carries the whole text as its accessible name, and the words keep real spaces
 *   between them, so screen readers and copy and paste get the sentence as written.
 * - A heading already on screen when it mounts is marked pending (data-line-reveal="pending")
 *   before the first paint, and CSS keeps its words hidden until the GSAP tween exists, so there is
 *   no flash of the words before they rise in. If GSAP fails, the mark comes off at once; if it never
 *   answers, a CSS animation (src/index.css, "Line reveal") shows the words after 1.2 s. No timers.
 * - A heading below the fold is never marked: it stays plain until GSAP sets it up for its trigger.
 */
export function LineReveal({ as: H = "h2", text, highlight, className }: LineRevealProps) {
  const { enabled } = useMotion();
  const heading = useRef<HTMLHeadingElement>(null);

  // Before paint: hide the words of a heading that is already in view, until its tween exists.
  useBeforePaint(() => {
    const el = heading.current;
    if (!enabled || !el) return;
    if (isInViewport(el.getBoundingClientRect(), window.innerHeight)) el.setAttribute(LINE_REVEAL_ATTR, PENDING);
    return () => el.setAttribute(LINE_REVEAL_ATTR, "");
  }, [enabled, text]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    const settle = () => heading.current?.setAttribute(LINE_REVEAL_ATTR, "");
    loadGsap()
      .then(({ gsap }) => {
        const el = heading.current;
        if (cancelled || !el) return;
        const words = Array.from(el.querySelectorAll<HTMLElement>("[data-line-word]"));
        const lines = lineIndexes(words.map((w) => w.getBoundingClientRect().top));
        const tween = gsap.from(words, {
          opacity: 0,
          y: LINE_REVEAL.risePx,
          duration: LINE_REVEAL.durationS,
          ease: "power2.out",
          delay: (i: number) => (lines[i] ?? 0) * LINE_REVEAL.staggerS,
          scrollTrigger: { trigger: el, start: "top 88%", once: true },
        });
        // The tween now holds the words (its inline styles), so the pending CSS and its safety
        // animation stop applying and can never override it.
        settle();
        undo = () => {
          tween.scrollTrigger?.kill();
          tween.kill();
          gsap.set(words, { clearProps: "opacity,transform" });
        };
      })
      .catch(settle);
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled, text]);

  return <LineRevealMarkup as={H} text={text} highlight={highlight} className={className} split={enabled} headingRef={heading} />;
}

/** The heading itself: plain (split false) or with each word wrapped so it can move (split true). */
export function LineRevealMarkup({
  as: H = "h2",
  text,
  highlight,
  className,
  split,
  headingRef,
}: LineRevealProps & { split: boolean; headingRef?: React.Ref<HTMLHeadingElement> }) {
  const { lead, tail } = splitHighlight(text, highlight);
  if (!split) {
    return (
      <H className={className}>
        {tail ? (
          <>
            {lead}
            {lead ? " " : null}
            <Highlight>{tail}</Highlight>
          </>
        ) : (
          lead
        )}
      </H>
    );
  }

  const leadWords = splitWords(lead);
  const tailWords = tail ? splitWords(tail) : [];
  return (
    <H ref={headingRef} aria-label={text.trim()} data-line-reveal="" className={cn(className)}>
      <Words words={leadWords} first={0} />
      {tail ? (
        <>
          {leadWords.length ? " " : null}
          <Highlight>
            <Words words={tailWords} first={leadWords.length} />
          </Highlight>
        </>
      ) : null}
    </H>
  );
}
