import { useEffect, useRef } from "react";
import { CLOSING_START, DEPTHS, OPEN, PART, SCREENS, TILT, closing, morph, outlines, type ClosingValues } from "@/site/components/closing-passage";
import { usePinned } from "./grid-motion";
import { loadGsap } from "./gsap-loader";

/**
 * Scroll motion for the home page's ending (src/site/components/closing.tsx).
 *
 * - "pin" (wide screen, fine pointer, motion allowed; the roadmap's thresholds): the stage, the whole window,
 *   pins for SCREENS extra screens. The hexagon that the dots have made opens into the closing card (a clip-path
 *   polygon from the hexagon to the card's rounded rectangle, point for point), turning in depth over three
 *   layers; the card is held; it gives way to its dots, and the view goes into one of them. Every step is
 *   scrubbed and reversible. The dots themselves are drawn by closing-dots.ts from the values moved here.
 * - "still" (reduced motion, touch, small screens, or GSAP failed to load): nothing here runs; the closing band
 *   and the footer are as on every other page.
 *
 * The card's float and the footer button's bob are CSS animations (index.css), marked there; this only says,
 * by an attribute, while each may run: the card held, the footer on screen.
 */
export function useClosingMotion() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { mode, fail } = usePinned();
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
          part("ride", { trigger: questions, start: "top bottom", endTrigger: root, end: "top top" });
          part("show", { trigger: questions, start: "top 85%", end: "top 40%" });
          part("gather", { trigger: root, start: "top 62%", end: "top top" });

          const timeline = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { ...common, trigger: el, pin: el, pinSpacing: false, start: "top top", end: () => `+=${reserve.offsetHeight}` },
          });
          const span = ([from, to]: readonly [number, number]) => ({ at: from, duration: to - from });
          const value = (name: "merge" | "gone" | "swell" | "burst" | "zoom", ease = "none") => timeline.fromTo(closing, { [name]: 0 }, { [name]: 1, duration: span(PART[name]).duration, ease, immediateRender: false }, PART[name][0]);
          /** The outline, for the card's size now; cut again on every refresh. */
          const cut = () => {
            const { width, height } = getComputedStyle(card);
            const { hexagon, card: whole } = outlines(parseFloat(width), parseFloat(height));
            for (const part of [card, ...layers]) part.style.clipPath = morph(hexagon, whole);
          };
          cut();

          timeline.set(turn, { [OPEN]: 0 }, 0);
          timeline.set(card, { opacity: 0, pointerEvents: "none" }, 0);
          timeline.set(layers, { opacity: 0 }, 0);
          timeline.set(words, { opacity: 0 }, 0);
          value("merge");
          timeline.to(card, { opacity: 1, duration: span(PART.solid).duration }, PART.solid[0]);
          value("gone");

          // Open: the outline all the way, the turn in depth out and back, so it ends flat and exactly in place.
          const open = span(PART.open);
          const out = open.duration * TILT.peak;
          timeline.to(turn, { [OPEN]: 1, duration: open.duration, ease: "power1.inOut" }, open.at);
          timeline.fromTo(turn, { rotationX: 0, rotationY: 0, z: 0 }, { rotationX: TILT.x, rotationY: TILT.y, z: TILT.z, duration: out, ease: "sine.inOut" }, open.at);
          timeline.to(turn, { rotationX: 0, rotationY: 0, z: 0, duration: open.duration - out, ease: "sine.inOut" }, open.at + out);
          timeline.set(layers, { opacity: 1 }, open.at + 0.001);
          layers.forEach((layer, i) => {
            timeline.fromTo(layer, { z: 0 }, { z: DEPTHS[i]!, duration: out, ease: "sine.inOut" }, open.at);
            timeline.to(layer, { z: 0, duration: open.duration - out, ease: "sine.inOut" }, open.at + out);
          });
          timeline.to(words, { opacity: 1, duration: span(PART.words).duration }, PART.words[0]);
          // Held: the outline is the card's own rounded rectangle, and the layers are right behind it.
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

          const tell = (range: "active" | "full") => (self: { isActive: boolean }) => {
            closing[range] = self.isActive;
            closing.onActive?.();
          };
          const pinEnd = () => `top+=${reserve.offsetHeight} top`;
          ScrollTrigger.create({ trigger: questions, start: "top 85%", endTrigger: root, end: pinEnd, onToggle: tell("active"), onRefresh: tell("active") });
          // It begins while the first is still on (the zoom is over by PART.zoom's end), so there is no place between.
          const inked = () => `top+=${((PART.zoom[1] + 0.05) / SCREENS) * reserve.offsetHeight} top`;
          ScrollTrigger.create({ trigger: root, start: inked, endTrigger: footer, end: "bottom top", onToggle: tell("full"), onRefresh: tell("full") });

          const mark = (target: HTMLElement, name: string) => (self: { isActive: boolean }) => target.toggleAttribute(name, self.isActive);
          ScrollTrigger.create({ trigger: root, onRefresh: cut });
          const heldAt = (at: number) => () => `top+=${(at / SCREENS) * reserve.offsetHeight} top`;
          const held = mark(root, "data-closing-held");
          ScrollTrigger.create({ trigger: root, start: heldAt(PART.held[0]), end: heldAt(PART.held[1] - 0.06), onToggle: held, onRefresh: held });
          const seen = mark(footer, "data-on-screen");
          ScrollTrigger.create({ trigger: footer, start: "top bottom", end: "bottom top", onToggle: seen, onRefresh: seen });
        });

        // Other triggers on the page measure again with the pin in place.
        ScrollTrigger.refresh();
        undo = () => {
          context.revert();
          for (const part of [card, ...layers]) part.style.clipPath = "";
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
  }, [enabled]);

  return { section, stage, mode };
}
