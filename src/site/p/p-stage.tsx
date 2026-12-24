import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { loadGsap } from "@/site/motion/gsap-loader";
import { beatSection, type PBeat } from "./beats";
import { PCharacter, readRig } from "./p-character";
import { setPRig } from "./p-guide";
import { P_EASE, addBlink, addHop, addPose, addTalk, addWalk, addWave, setRig, type PTimeline } from "./p-motion";
import { lookAt, placeP, type PSpot, type Rect } from "./p-place";
import { NEUTRAL, P_LOOKS, P_POSES, type PPose, type PPoseName } from "./p-poses";

/** P's box on screen: the drawing is 120px tall and 84px wide (its 280 by 400 box). */
export const P_SIZE = { width: 84, height: 120 } as const;
/** Scroll, as a share of the screen's height, that P stays at a beat (moving with the page) before walking on. */
export const P_HOLD = 0.4;
/** The scroll a line is said over, as a share of the screen's height. */
export const P_TALK = 0.35;
/** The shortest walk between two beats, as a share of the screen's height. */
export const P_MIN_WALK = 0.25;
/** After the last beat P walks back to its corner over this share of the screen's height. */
export const P_HOME_WALK = 0.5;

/** What P does at a spot, by the side it stands on: point at the anchor, or smile down at it from its top edge. */
export const POSE_FOR_SIDE: Record<PSpot["side"], PPoseName> = { left: "point-right", right: "point-left", top: "happy", below: "point-up" };

/** One beat, planned: where (in scroll pixels) P arrives and leaves, and where it stands. */
interface Planned {
  arrive: number;
  leave: number;
  pinned: boolean;
  spot: PSpot | null;
  pose: PPose;
}

/**
 * P on screen (loaded on its own, only when p-guide.tsx shows P).
 *
 * ScrollTrigger drives everything from the page's scroll position; nothing runs on a timer:
 * - On every ScrollTrigger refresh, each beat is planned: where P arrives (ScrollTrigger's own start
 *   positions: the section's top, or the start of its pin) and the spot P stands on there, worked out
 *   from the anchor's box as it will be on screen then (p-place.ts).
 * - One timeline, scrubbed by the whole page's scroll, walks P from spot to spot between beats (the
 *   wrapper's x and y, and the walk cycle on the rig), keeps it beside its anchor while the page
 *   scrolls on (or still while a section is pinned), and walks it back to its corner after the last.
 * - On arrival (entering a beat's stay, either way) P blinks, hops, looks at the anchor and points at
 *   it, and the bubble crossfades to the line on whichever side of P has room. The mouth says the
 *   line while the page scrolls through the start of the stay (scrubbed).
 * - Between beats, crossing any other block turns the eyes down or up, from ScrollTrigger's own
 *   direction.
 * The bubble's text is aria-hidden: the page says it all. The Hide button is a real button.
 */
export default function PStage({ beats, onHide }: { beats: readonly PBeat[]; onHide: () => void }) {
  const walker = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const lineA = useRef<HTMLSpanElement>(null);
  const lineB = useRef<HTMLSpanElement>(null);
  // Hidden (and out of the tab order) until GSAP has set P up; if GSAP never loads, P never shows.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const outer = walker.current;
    const el = root.current;
    const art = svg.current;
    const box = bubble.current;
    const slots = [lineA.current, lineB.current];
    if (!outer || !el || !art || !box || !slots[0] || !slots[1]) return;
    let cancelled = false;
    let undo: (() => void) | undefined;

    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (cancelled) return;
      const rig = readRig(art);
      if (!rig) return;
      setRig(gsap, rig, NEUTRAL);
      gsap.set(slots, { opacity: 0 });
      setPRig(rig);

      const sections = beats.map((beat) => document.querySelector<HTMLElement>(beatSection(beat)));
      // Each section's top on the page: ScrollTrigger's own start for "top top".
      const tops = sections.map((section) => (section ? ScrollTrigger.create({ trigger: section, start: "top top" }) : null));

      let plan: Planned[] = [];
      let current = -1;
      let visible = 0;
      let played: PTimeline | null = null;

      const show = (index: number) => {
        const beat = beats[index]!;
        const planned = plan[index];
        if (!planned?.spot || index === current) return;
        current = index;
        outer.dataset.pBubble = planned.spot.bubble;
        played?.kill();
        const tl = gsap.timeline();
        addBlink(tl, rig, 0, planned.pose);
        addPose(tl, rig, planned.pose, 0);
        addHop(tl, rig, 0, planned.pose);
        if (beat.wave) addWave(tl, rig, 0, planned.pose);
        played = tl;
        // Crossfade the bubble: the hidden slot takes the new line and fades in over the old one.
        const next = slots[1 - visible]!;
        next.textContent = beat.line;
        gsap.to(next, { opacity: 1, duration: 0.25, ease: P_EASE, overwrite: true });
        gsap.to(slots[visible]!, { opacity: 0, duration: 0.2, ease: P_EASE, overwrite: true });
        visible = 1 - visible;
      };

      /** Plans every beat from the page as it is laid out now. */
      const makePlan = (): Planned[] => {
        const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
        const vh = viewport.height;
        const end = ScrollTrigger.maxScroll(window);
        const bubbleSize = { width: box.offsetWidth || 220, height: Math.max(box.offsetHeight, 84) };
        // Always clear of the site header and the back-to-top button.
        const always: Rect[] = [
          { left: 0, top: 0, width: viewport.width, height: 80 },
          { left: viewport.width - 76, top: vh - 76, width: 76, height: 76 },
        ];
        const planned: Planned[] = beats.map((beat, i) => {
          const section = sections[i];
          const top = tops[i];
          const none: Planned = { arrive: 0, leave: 0, pinned: false, spot: null, pose: NEUTRAL };
          if (!section || !top) return none;
          const pin = ScrollTrigger.getAll().find((t) => t.pin instanceof HTMLElement && section.contains(t.pin));
          const frame = (pin?.pin as HTMLElement | undefined) ?? section;
          // Arrival: the start of the pin, or the section's top at `arrive` of the screen.
          const arrive = pin ? pin.start : Math.min(Math.max(top.start - (beat.arrive ?? 0.55) * vh, 0), end);
          const leave = pin ? pin.end : arrive + P_HOLD * vh;
          // Where the frame's top is on screen at arrival; every box inside moves with its frame. A
          // pinned frame is held where its pin's start puts it: the climb pins "center center", so its
          // stage is centred on the screen.
          const frameTop = pin ? (vh - frame.offsetHeight) / 2 : top.start - arrive;
          const frameBox = frame.getBoundingClientRect();
          const onScreen = (node: Element): Rect => {
            const r = node.getBoundingClientRect();
            return { left: r.left, top: frameTop + (r.top - frameBox.top), width: r.width, height: r.height };
          };
          const anchorNode = beat.anchor ? section.querySelector(beat.anchor) : section;
          if (!anchorNode) return none;
          const anchor = onScreen(anchorNode);
          const avoid = [anchor, ...beat.avoid.flatMap((selector) => Array.from(section.querySelectorAll(selector)).map(onScreen)), ...always];
          const spot = placeP({ anchor, side: beat.side, avoid, viewport, p: P_SIZE, bubble: bubbleSize });
          const base = P_POSES[beat.pose ?? (spot ? POSE_FOR_SIDE[spot.side] : "neutral")];
          const look = spot ? lookAt(spot, P_SIZE, anchor) : P_LOOKS.ahead;
          return { arrive, leave, pinned: !!pin, spot, pose: { ...base, lookX: look.x, lookY: look.y } };
        });
        // Leave room to walk: a stay ends at least P_MIN_WALK of a screen before the next arrival.
        for (let i = 0; i < planned.length - 1; i++) {
          const next = planned[i + 1]!;
          planned[i]!.leave = Math.max(planned[i]!.arrive, Math.min(planned[i]!.leave, next.arrive - P_MIN_WALK * vh));
        }
        return planned;
      };

      let built: { kill: () => void }[] = [];
      const build = () => {
        for (const item of built) item.kill();
        built = [];
        plan = makePlan();
        const vh = window.innerHeight;
        const first = plan.find((p) => p.spot);
        if (!first?.spot) return;

        const walk = gsap.timeline({ paused: true });
        walk.set(outer, { x: first.spot.x, y: first.spot.y, opacity: 1 }, 0);
        let at = { x: first.spot.x, y: first.spot.y };
        let from = 0; // where the last stay ended, in scroll pixels
        let shown = true;
        const moveTo = (target: { x: number; y: number }, start: number, finish: number, pose: PPose) => {
          const length = Math.max(finish - start, 1);
          walk.to(outer, { x: target.x, y: target.y, duration: length, ease: "none" }, start);
          addWalk(walk, rig, start, length, target.x - at.x, target.y - at.y, pose);
          at = { ...target };
        };
        plan.forEach((beat, i) => {
          if (!beat.spot) {
            // No room (the pinned climb on a cramped screen): P steps out for this beat.
            if (shown) walk.to(outer, { opacity: 0, duration: Math.max((beat.arrive - from) * 0.2, 1), ease: "none" }, from);
            shown = false;
            from = Math.max(from, beat.leave);
            return;
          }
          if (!shown) {
            walk.to(outer, { opacity: 1, duration: Math.max((beat.arrive - from) * 0.2, 1), ease: "none" }, from);
            shown = true;
          }
          if (i > 0 && beat.arrive > from) moveTo(beat.spot, from, beat.arrive, beat.pose);
          // Stay: beside the anchor while the page scrolls on, or still while the section is pinned.
          const stay = beat.leave - beat.arrive;
          if (!beat.pinned && stay > 0) {
            walk.to(outer, { y: beat.spot.y - stay, duration: stay, ease: "none" }, beat.arrive);
            at = { x: beat.spot.x, y: beat.spot.y - stay };
          }
          from = Math.max(from, beat.leave);
        });
        // Home: back to the corner above the back-to-top button.
        const home = { x: document.documentElement.clientWidth - 24 - P_SIZE.width, y: vh - 80 - P_SIZE.height };
        const homeAt = Math.min(from + P_HOME_WALK * vh, ScrollTrigger.maxScroll(window));
        if (homeAt > from) {
          if (!shown) walk.to(outer, { opacity: 1, duration: (homeAt - from) * 0.2, ease: "none" }, from);
          moveTo(home, from, homeAt, NEUTRAL);
        }
        // Timeline time is scroll pixels: scrubbed from the top of the page to the end of the walk home.
        const driver = ScrollTrigger.create({ start: 0, end: Math.max(walk.duration(), 1), scrub: true, animation: walk });
        built.push(driver, walk);

        plan.forEach((beat, i) => {
          if (!beat.spot) return;
          // Arriving, either way: P stops and says its line.
          built.push(
            ScrollTrigger.create({
              start: beat.arrive === 0 ? -1 : beat.arrive,
              end: Math.max(beat.leave, beat.arrive + 1),
              onEnter: () => show(i),
              onEnterBack: () => show(i),
            }),
          );
          const talk = gsap.timeline({ paused: true });
          addTalk(talk, rig, beats[i]!.line, 0, 1, beat.pose);
          const said = Math.max(120, Math.min(beat.leave - beat.arrive, P_TALK * vh));
          built.push(ScrollTrigger.create({ start: beat.arrive, end: beat.arrive + said, scrub: true, animation: talk }), talk);
        });
        setReady(true);
        gsap.to(el, { opacity: 1, duration: 0.3, ease: P_EASE });
      };

      // Eyes follow the scroll's direction as the page's other blocks pass the middle of the screen.
      const eyes = Array.from(document.querySelectorAll<HTMLElement>("#main > * > *"))
        .filter((block) => !sections.some((section) => section && (section === block || section.contains(block) || block.contains(section))))
        .map((block) =>
          ScrollTrigger.create({
            trigger: block,
            start: "top 60%",
            end: "bottom 60%",
            onToggle: (self) => {
              gsap.to(rig.pupils, { y: self.direction > 0 ? P_LOOKS.down.y : P_LOOKS.up.y, duration: 0.3, ease: P_EASE, overwrite: "auto" });
            },
          }),
        );

      // Plan again whenever ScrollTrigger measures the page again (resizes, the climb's pin, late images).
      ScrollTrigger.addEventListener("refresh", build);
      build();

      undo = () => {
        ScrollTrigger.removeEventListener("refresh", build);
        played?.kill();
        for (const item of [...built, ...eyes, ...tops]) item?.kill();
        gsap.killTweensOf([outer, el, ...slots]);
        setPRig(null);
      };
    }, () => undefined);

    return () => {
      cancelled = true;
      undo?.();
    };
  }, [beats]);

  return (
    <div
      ref={walker}
      data-p-guide=""
      data-p-bubble="left"
      className={cn("p-guide group pointer-events-none fixed top-0 left-0 z-40 print:hidden", !ready && "invisible")}
      style={{ width: P_SIZE.width, height: P_SIZE.height, opacity: 0 }}
    >
      <div ref={root} className="relative size-full" style={{ opacity: 0 }}>
        <div
          ref={bubble}
          className="absolute top-0 right-[calc(100%+8px)] w-[220px] rounded-[14px] border border-line bg-canvas px-3.5 pt-2.5 pb-2 text-ink group-data-[p-bubble=right]:right-auto group-data-[p-bubble=right]:left-[calc(100%+8px)]"
        >
          <p aria-hidden="true" className="grid text-[14px] leading-snug">
            <span ref={lineA} className="[grid-area:1/1]" />
            <span ref={lineB} className="[grid-area:1/1]" />
          </p>
          <button
            type="button"
            onClick={onHide}
            className="pointer-events-auto mt-1 -ml-1 inline-flex min-h-6 cursor-pointer items-center rounded-[6px] px-1 text-[12.5px] text-muted underline underline-offset-2 hover:text-ink"
          >
            Hide P
          </button>
          {/* The bubble's tail, pointing at P: on the bubble's right edge, or its left when the bubble is on P's right. */}
          <span
            aria-hidden="true"
            className="absolute top-5 -right-[8px] size-3.5 rotate-45 border-t border-r border-line bg-canvas group-data-[p-bubble=right]:right-auto group-data-[p-bubble=right]:-left-[8px] group-data-[p-bubble=right]:border-t-0 group-data-[p-bubble=right]:border-r-0 group-data-[p-bubble=right]:border-b group-data-[p-bubble=right]:border-l"
          />
        </div>
        <PCharacter ref={svg} className="h-[120px] w-[84px]" />
      </div>
    </div>
  );
}
