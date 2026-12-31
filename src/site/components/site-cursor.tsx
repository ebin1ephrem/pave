import { useEffect, useRef, useState } from "react";
import { CURSOR_ATTR, FINE_POINTER_QUERY, HIDDEN, cursorModeFor, nextCursor, type CursorEvent, type CursorState } from "@/site/cursor";

/**
 * The drawn cursor itself: the same ink dot as the CSS cursor, and a thin accent ring around it over
 * things to press or type in. Never focusable, hidden from assistive technology, and pointer-events: none
 * (custom-cursor.css), so clicks, focus and keys are untouched.
 */
export function CursorView({ shown, mode }: CursorState) {
  return (
    <div aria-hidden="true" className="site-cursor" data-shown={shown && mode !== "off"}>
      <span className="site-cursor-ring" data-on={mode === "ring"} />
      <span className="site-cursor-dot" />
    </div>
  );
}

/**
 * Mounted only in SiteLayout, so the signed-in app never has it. Renders nothing until it knows the
 * pointer is fine; the system cursor is hidden only after the first mouse move, and comes back when
 * this unmounts or the pointer turns coarse.
 */
export function SiteCursor() {
  const [fine, setFine] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(FINE_POINTER_QUERY);
    const update = () => setFine(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return fine ? <FineCursor /> : null;
}

function FineCursor() {
  const [state, setState] = useState<CursorState>(HIDDEN);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    let x = 0;
    let y = 0;
    let frame = 0;
    let current = HIDDEN;

    const apply = (event: CursorEvent) => {
      const next = nextCursor(current, event);
      if (next === current) return;
      current = next;
      setState(next);
      if (next.shown) html.setAttribute(CURSOR_ATTR, "on");
      else if (event.type === "touch" || (event.type === "move" && event.pointerType !== "mouse")) html.removeAttribute(CURSOR_ATTR);
    };

    const place = () => {
      frame = 0;
      root.current?.style.setProperty("transform", `translate3d(${x}px, ${y}px, 0)`);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        x = e.clientX;
        y = e.clientY;
        // Place it before it fades in, so the first frame is already under the pointer.
        if (!current.shown) place();
        else if (!frame) frame = requestAnimationFrame(place);
      }
      apply({ type: "move", pointerType: e.pointerType, mode: cursorModeFor(e.target instanceof Element ? e.target : null) });
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") apply({ type: "touch" });
    };
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) apply({ type: "leave" });
    };
    const onLeave = () => apply({ type: "leave" });

    // pointerover also arrives after a scroll moves a new element under a still pointer.
    const opts = { passive: true } as const;
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("pointerover", onMove, opts);
    window.addEventListener("pointerdown", onDown, opts);
    window.addEventListener("pointerout", onOut, opts);
    window.addEventListener("blur", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerover", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerout", onOut);
      window.removeEventListener("blur", onLeave);
      if (frame) cancelAnimationFrame(frame);
      html.removeAttribute(CURSOR_ATTR);
    };
  }, []);

  return (
    <div ref={root} className="site-cursor-anchor">
      <CursorView {...state} />
    </div>
  );
}
