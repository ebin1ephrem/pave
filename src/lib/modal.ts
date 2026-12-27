import { useEffect, useRef, type RefObject } from "react";

/** Elements that take focus with Tab. */
export const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(", ");

/**
 * Where Tab should send focus inside a modal with `count` focusable items, when item `current` has
 * focus (-1: focus is on none of them). Returns the index to focus, -1 to keep focus where it is
 * (nothing focusable), or null to let the browser move as usual.
 */
export function tabTarget(count: number, current: number, shift: boolean): number | null {
  if (count === 0) return -1;
  if (current === -1) return shift ? count - 1 : 0;
  if (!shift && current === count - 1) return 0;
  if (shift && current === 0) return count - 1;
  return null;
}

/** The parts of an element that inertOutside uses (a DOM Element has them all). */
export interface TreeNode {
  parentElement: TreeNode | null;
  children: ArrayLike<TreeNode>;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/**
 * Makes everything outside `el` inert, up to `root` (usually document.body): every sibling of `el`
 * and of each of its ancestors. Returns a function that undoes exactly what it changed; elements
 * that were already inert stay inert.
 */
export function inertOutside(el: TreeNode, root: TreeNode): () => void {
  const changed: TreeNode[] = [];
  let node = el;
  while (node !== root && node.parentElement) {
    const parent = node.parentElement;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      changed.push(sibling);
    }
    node = parent;
  }
  return () => {
    for (const s of changed) s.removeAttribute("inert");
  };
}

/** Stops the page behind from scrolling. Returns a function that restores the previous value. */
export function lockScroll(body: { style: { overflow: string } }): () => void {
  const previous = body.style.overflow;
  body.style.overflow = "hidden";
  return () => {
    body.style.overflow = previous;
  };
}

/**
 * Modal dialog behaviour for the element in `ref`, while it is mounted: the page behind is inert and
 * does not scroll, Tab and Shift+Tab wrap inside, Escape calls onClose, focus starts on
 * `initialFocus` (or the dialog) and goes back to the element that opened it when it closes.
 */
export function useModal(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocus?: RefObject<HTMLElement | null>,
) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restoreInert = inertOutside(el, document.body);
    const unlock = lockScroll(document.body);
    (initialFocus?.current ?? el).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.getClientRects().length > 0);
      const active = document.activeElement;
      const target = tabTarget(items.length, items.findIndex((x) => x === active), e.shiftKey);
      if (target === null) return;
      e.preventDefault();
      if (target >= 0) items[target]?.focus();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      restoreInert();
      unlock();
      if (opener?.isConnected) opener.focus();
    };
  }, [ref, initialFocus]);
}
