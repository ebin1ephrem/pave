/**
 * Drawn cursor for the public site: the rules, kept free of the DOM so they can be tested.
 * Cosmetic only. The pointer position stays in memory for the next frame and is never stored or sent.
 * The view and the listeners are in components/site-cursor.tsx; the styles in custom-cursor.css.
 */

/** Only a mouse or trackpad that can hover. Touch screens, pens and coarse pointers never get it. */
export const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";

/** Set on <html> while the drawn cursor is showing, so the CSS hides the system cursor. Without it
 * (script not loaded, or no mouse move yet) the system cursor and the CSS dot stay as they are. */
export const CURSOR_ATTR = "data-site-cursor";

/** Where the ring shows: things to press, and anything given a pointer cursor. */
export const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  '[role="button"]',
  "summary",
  "label[for]",
  '[class*="cursor-pointer"]',
  '[style*="cursor: pointer"]',
].join(", ");

/** Fields: the system cursor (the text cursor in text fields) is never hidden here, and no ring or
 * dot is drawn. Must match the :not(...) list in custom-cursor.css. */
export const FIELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Controls that cannot be used: the drawn cursor steps aside and the system "not allowed" shows. */
export const DISABLED_SELECTOR = ':disabled, [aria-disabled="true"]';

export type CursorMode = "dot" | "ring" | "off";

/** What to draw over this element. */
export function cursorModeFor(target: { closest(selector: string): unknown } | null): CursorMode {
  if (!target) return "dot";
  if (target.closest(DISABLED_SELECTOR) || target.closest(FIELD_SELECTOR)) return "off";
  return target.closest(INTERACTIVE_SELECTOR) ? "ring" : "dot";
}

export interface CursorState {
  /** The pointer is over the page and the cursor should be drawn. */
  shown: boolean;
  mode: CursorMode;
}

export const HIDDEN: CursorState = { shown: false, mode: "dot" };

export type CursorEvent =
  | { type: "move"; pointerType: string; mode: CursorMode }
  | { type: "leave" }
  | { type: "touch" };

/** The next state. Only a mouse moves it into view; leaving the window or touching the screen hides it. */
export function nextCursor(state: CursorState, event: CursorEvent): CursorState {
  switch (event.type) {
    case "move":
      if (event.pointerType !== "mouse") return HIDDEN;
      if (state.shown && state.mode === event.mode) return state;
      return { shown: true, mode: event.mode };
    case "leave":
    case "touch":
      return state.shown ? HIDDEN : state;
  }
}
