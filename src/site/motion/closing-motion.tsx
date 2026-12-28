import { useEffect, useRef } from "react";
import { CLOSING_START, DEPTHS, PART, SCREENS, TILT, closing, type ClosingValues } from "@/site/components/closing-passage";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";
import { READY_ATTR, screenHeight, showStart } from "./stage";

/**
 * Scroll motion for the home page's ending (src/site/components/closing.tsx).
 *
 * - "pin" (motion allowed, on every device; stage.ts): the stage, the whole window,
 *   pins for SCREENS extra screens. The dots, gathered over the card's rectangle by then, fill it; the solid
 *   card comes in over them, leaning back over three layers, and settles flat; it is held; it gives way to its
 *   own dots, and the view goes into one of them. Every step is scrubbed and reversible. The dots themselves
 *   are drawn by closing-dots.ts from the values moved here, leaning exactly as the card does.
 * - "still" (reduced motion, a tiny window, or GSAP failed to load): nothing here runs; the closing band
 *   and the footer are as on every other page.
 *
 * The card's float and the footer button's bob are CSS animations (index.css), marked there; this only says,
 * by an attribute, while each may run: the card held, the footer on screen.
 */
export function useClosingMotion() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { mode, layout, held, fail } = usePinned();
  const enabled = mode === "pin";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        const root = section.current;
        const el = stage.current;
        if (cancelled || !root || !el) return;
        const one = (name: string) => el.querySelector<HTMLElement>(`[data-closing-${name}]`);
        const [turn, card, words, reserve] = [one("turn"), one("card"), one("words"), root.querySelector<HTMLElement>("[data-closing-reserve]")];
        const layers = Array.from(el.querySelectorAll<HTMLElement>("[data-closing-layer]"));
        const questions = document.querySelector<HTMLElement>("[data-questions]");
        const footer = document.querySelector<HTMLElement>("[data-home-footer]");
        if (!turn || !card || !words || !reserve || !questions || !footer || layers.length !== DEPTHS.length) return;

        const context = gsap.context(() => {
          const common = { scrub: true, invalidateOnRefresh: true } as const;
          const part = (name: keyof ClosingValues, scrollTrigger: ScrollTrigger.Vars) => gsap.fromTo(closing, { [name]: 0 }, { [name]: 1, ease: "none", overwrite: false, scrollTrigger: { ...common, ...scrollTrigger } });
          part("ride", { trigger: questions, start: () => `top ${screenHeight()}px`, endTrigger: root, end: "top top" });
          part("show", { trigger: questions, start: "top 85%", end: "top 40%" });
          part("gather", { trigger: root, start: "top 75%", end: "top top" });

          const timeline: ReturnType<typeof gsap.timeline> = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { ...common, trigger: el, ...(held === "gsap" ? { pin: el, pinSpacing: false } : {}), start: "top top", end: () => `+=${reserve.offsetHeight}`, onRefresh: showStart(held, () => timeline) },
          });
          const span = ([from, to]: readonly [number, number]) => ({ at: from, duration: to - from });
          const value = (name: "merge" | "gone" | "swell" | "burst" | "zoom", ease = "none") => timeline.fromTo(closing, { [name]: 0 }, { [name]: 1, duration: span(PART[name]).duration, ease, immediateRender: false }, PART[name][0]);
          timeline.set(card, { opacity: 0, pointerEvents: "none" }, 0);
          timeline.set(layers, { opacity: 0 }, 0);
          timeline.set(words, { opacity: 0 }, 0);
          value("merge");
          timeline.to(card, { opacity: 1, duration: span(PART.solid).duration }, PART.solid[0]);
          value("gone");

          // The lean, the same for the card and for the dots on it: back while they fill, then flat, exactly in place.
          const [level, leant] = [{ rotationX: 0, rotationY: 0, z: 0 }, { rotationX: TILT.x, rotationY: TILT.y, z: TILT.z }];
          const [back, flat] = [span(PART.lean), span(PART.flat)];
          timeline.fromTo(turn, level, { ...leant, duration: back.duration, ease: "sine.inOut" }, back.at);
          timeline.fromTo(closing, { lean: 0 }, { lean: 1, duration: back.duration, ease: "sine.inOut", immediateRender: false }, back.at);
          timeline.to(turn, { ...level, duration: flat.duration, ease: "sine.inOut" }, flat.at);
          timeline.to(closing, { lean: 0, duration: flat.duration, ease: "sine.inOut" }, flat.at);
          // The layers fall back once the card in front of them is solid, and close up as it settles.
          const depth = span(PART.layers);
          timeline.set(layers, { opacity: 1 }, depth.at);
          layers.forEach((layer, i) => {
            timeline.fromTo(layer, { z: 0 }, { z: DEPTHS[i]!, duration: depth.duration * 0.35, ease: "sine.out" }, depth.at);
            timeline.to(layer, { z: 0, duration: depth.duration * 0.65, ease: "sine.inOut" }, depth.at + depth.duration * 0.35);
          });
          // The words only once the card stands finished.
          timeline.to(words, { opacity: 1, duration: span(PART.words).duration }, PART.words[0]);
          // Held: flat, with the layers right behind it.
          timeline.set(layers, { opacity: 0 }, PART.held[0]);
          timeline.set(card, { pointerEvents: "auto" }, PART.held[0]);
          timeline.set(card, { pointerEvents: "none" }, PART.held[1]);
          // Apart: its dots swell under it, it fades off them, and they fly.
          timeline.to(words, { opacity: 0, duration: span(PART.wordsOut).duration }, PART.wordsOut[0]);
          value("swell");
          timeline.to(card, { opacity: 0, duration: span(PART.fade).duration }, PART.fade[0]);
          value("burst", "power1.in");
          value("zoom", "power1.inOut");
          timeline.set({}, {}, SCREENS);

          // By `progress`: right after a refresh `isActive` can still say what was so in the middle of it.
          const within = (self: { progress: number }) => self.progress > 0 && self.progress < 1;
          const tell = (range: "active" | "full") => (self: { progress: number }) => {
            closing[range] = within(self);
            closing.onActive?.();
          };
          const pinEnd = () => `top+=${reserve.offsetHeight} top`;
          ScrollTrigger.create({ trigger: questions, start: "top 85%", endTrigger: root, end: pinEnd, onToggle: tell("active"), onRefresh: tell("active") });
          // It begins while the first is still on (the zoom is over by PART.zoom's end), so there is no place between.
          const inked = () => `top+=${((PART.zoom[1] + 0.05) / SCREENS) * reserve.offsetHeight} top`;
          ScrollTrigger.create({ trigger: root, start: inked, endTrigger: footer, end: "bottom top", onToggle: tell("full"), onRefresh: tell("full") });

          const mark = (target: HTMLElement, name: string) => (self: { progress: number }) => target.toggleAttribute(name, within(self));
          const heldAt = (at: number) => () => `top+=${(at / SCREENS) * reserve.offsetHeight} top`;
          const resting = mark(root, "data-closing-held");
          ScrollTrigger.create({ trigger: root, start: heldAt(PART.held[0]), end: heldAt(PART.held[1] - 0.06), onToggle: resting, onRefresh: resting });
          const seen = mark(footer, "data-on-screen");
          ScrollTrigger.create({ trigger: footer, start: "top bottom", end: "bottom top", onToggle: seen, onRefresh: seen });
        });

        // Other triggers on the page measure again with the pin in place.
        el.toggleAttribute(READY_ATTR, held === "sticky");
        ScrollTrigger.refresh();
        undo = () => {
          context.revert();
          el.removeAttribute(READY_ATTR);
          root.removeAttribute("data-closing-held");
          footer.removeAttribute("data-on-screen");
          Object.assign(closing, CLOSING_START, { active: false, full: false });
          closing.onActive?.();
          ScrollTrigger.refresh();
        };
      })
      .catch(() => {
        if (!cancelled) fail();
      });
    return () => {
      cancelled = true;
      undo?.();
    };
    // `fail` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, layout, held]);

  return { section, stage, mode };
}
