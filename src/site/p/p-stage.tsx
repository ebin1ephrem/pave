import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { loadGsap } from "@/site/motion/gsap-loader";
import type { PBeat } from "./beats";
import { PCharacter, readRig } from "./p-character";
import { setPRig } from "./p-guide";
import { P_EASE, addBlink, addHop, addPose, addTalk, addWave, setRig, type PTimeline } from "./p-motion";
import { NEUTRAL, P_LOOKS, posed } from "./p-poses";

/**
 * P on screen (loaded on its own, only when p-guide.tsx shows P). Docked at the bottom right, above
 * the back-to-top button, about 120px tall, with a speech bubble to its left.
 *
 * ScrollTrigger drives everything, from the page's scroll position; nothing runs on a timer:
 * - a beat applies when its section enters or enters back: P blinks, hops, turns to the beat's pose
 *   and look (and waves, if the beat says so), and the bubble crossfades to the beat's line;
 * - the mouth says the line while the beat's talk range is scrolled through (scrubbed);
 * - between beats, crossing any other block of the page turns the eyes down (scrolling down) or up
 *   (scrolling up), from ScrollTrigger's own direction.
 * The bubble's text is aria-hidden: the page says it all. The Hide button is a real button.
 */
export default function PStage({ beats, onHide }: { beats: readonly PBeat[]; onHide: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const lineA = useRef<HTMLSpanElement>(null);
  const lineB = useRef<HTMLSpanElement>(null);
  // Hidden (and out of the tab order) until GSAP has set P up; if GSAP never loads, P never shows.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = root.current;
    const art = svg.current;
    const slots = [lineA.current, lineB.current];
    if (!el || !art || !slots[0] || !slots[1]) return;
    let cancelled = false;
    let undo: (() => void) | undefined;

    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (cancelled) return;
      const rig = readRig(art);
      if (!rig) return;
      setRig(gsap, rig, NEUTRAL);
      gsap.set(slots, { opacity: 0 });
      setReady(true);
      gsap.to(el, { opacity: 1, duration: 0.3, ease: P_EASE });
      setPRig(rig);

      const triggers: { kill: () => void }[] = [];
      let current = -1;
      let visible = 0;
      let played: PTimeline | null = null;

      const show = (index: number) => {
        if (index === current) return;
        current = index;
        const beat = beats[index]!;
        const pose = posed(beat.pose, beat.look);
        played?.kill();
        const tl = gsap.timeline();
        addBlink(tl, rig, 0, pose);
        addPose(tl, rig, pose, 0.05);
        addHop(tl, rig, 0.05, pose);
        if (beat.wave) addWave(tl, rig, 0.3, pose);
        played = tl;
        // Crossfade the bubble: the hidden slot takes the new line and fades in over the old one.
        const next = slots[1 - visible]!;
        next.textContent = beat.line;
        gsap.to(next, { opacity: 1, duration: 0.25, ease: P_EASE, overwrite: true });
        gsap.to(slots[visible]!, { opacity: 0, duration: 0.2, ease: P_EASE, overwrite: true });
        visible = 1 - visible;
      };

      const sections = beats.map((beat) => document.querySelector<HTMLElement>(beat.selector));
      beats.forEach((beat, i) => {
        const section = sections[i];
        if (!section) return;
        triggers.push(
          ScrollTrigger.create({
            trigger: section,
            start: beat.start ?? "top 60%",
            end: beat.end ?? "bottom 60%",
            onEnter: () => show(i),
            onEnterBack: () => show(i),
          }),
        );
        const talk = gsap.timeline({
          scrollTrigger: { trigger: section, start: beat.talk?.start ?? "top 75%", end: beat.talk?.end ?? "top 25%", scrub: true },
        });
        addTalk(talk, rig, beat.line, 0, 1, posed(beat.pose, beat.look));
        triggers.push({
          kill: () => {
            talk.scrollTrigger?.kill();
            talk.kill();
          },
        });
      });

      // Eyes follow the scroll's direction as the page's other blocks pass the middle of the screen.
      const blocks = Array.from(document.querySelectorAll<HTMLElement>("#main > * > *")).filter((block) => !sections.includes(block));
      for (const block of blocks) {
        triggers.push(
          ScrollTrigger.create({
            trigger: block,
            start: "top 60%",
            end: "bottom 60%",
            onToggle: (self) => {
              gsap.to(rig.pupils, { y: self.direction > 0 ? P_LOOKS.down.y : P_LOOKS.up.y, duration: 0.3, ease: P_EASE, overwrite: "auto" });
            },
          }),
        );
      }

      undo = () => {
        played?.kill();
        for (const trigger of triggers) trigger.kill();
        gsap.killTweensOf([el, ...slots]);
        setPRig(null);
      };
    }, () => undefined);

    return () => {
      cancelled = true;
      undo?.();
    };
  }, [beats]);

  return (
    <div ref={root} data-p-guide="" className={cn("p-guide pointer-events-none fixed right-6 bottom-20 z-40 flex items-end gap-1 print:hidden", !ready && "invisible")} style={{ opacity: 0 }}>
      <div className="relative mb-[72px] w-[220px] rounded-[14px] border border-line bg-canvas px-3.5 pt-2.5 pb-2 text-ink">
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
        {/* The bubble's tail, pointing at P. */}
        <span aria-hidden="true" className="absolute top-5 -right-[8px] size-3.5 rotate-45 border-t border-r border-line bg-canvas" />
      </div>
      <PCharacter ref={svg} className="h-[120px] w-auto shrink-0" />
    </div>
  );
}
