// Page transitions and focus after a route change (UI-2, item 2). One module, used by the public
// site's layout and the app shell. Removing it means: replace <PageTransition> with its children.
//
// - The new page fades in and rises 6px over 180ms (page-transition.css). Opacity and transform
//   only, so nothing moves in the layout; with reduced motion there is no animation at all.
// - Navigation is never held back: the new page is in place at once, the animation only shows it.
// - After a route change (not on the first page load), keyboard and screen-reader focus moves to
//   the page's heading, unless the page has already put focus somewhere inside itself.
import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import "./page-transition.css";

/** The last path a page was shown for. In memory only; null until the first page has been shown. */
let lastPath: string | null = null;

/** For tests: forget the last path, as on a fresh page load. */
export function resetRouteFocus(): void {
  lastPath = null;
}

/**
 * Whether focus should move to the new page's heading: only when the path changed after the first
 * page, the address has no #target (anchor links move focus themselves), and the page has not
 * already focused something inside itself (a form field or a heading of its own).
 */
export function shouldMoveFocus(input: { previous: string | null; pathname: string; hash: string; focusInside: boolean }): boolean {
  return input.previous !== null && input.previous !== input.pathname && !input.hash && !input.focusInside;
}

interface Focusable {
  focus(options?: FocusOptions): void;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
}

/**
 * Focuses the first <h1> in the page, or the page container when there is none. Either gets
 * tabindex="-1" when it has no tabindex: focusable by script, never added to the tab order.
 * Focus does not scroll the page.
 */
export function focusPageHeading(container: Focusable & { querySelector(selector: string): Focusable | null }): Focusable {
  const target = container.querySelector("h1") ?? container;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  return target;
}

/** Wraps a page. `routeKey` restarts the fade for a new page in a layout that stays mounted. */
export function PageTransition({ children, routeKey, className }: { children: ReactNode; routeKey?: string; className?: string }) {
  const { pathname, hash } = useLocation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = ref.current;
    const previous = lastPath;
    lastPath = pathname;
    if (!container) return;
    const focusInside = container.contains(document.activeElement) && document.activeElement !== container;
    if (shouldMoveFocus({ previous, pathname, hash, focusInside })) focusPageHeading(container);
    // Only a new path counts: a #target or a query change on the same page is not a new page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <div key={routeKey} ref={ref} data-page-transition="" className={cn("page-enter outline-none", className)}>
      {children}
    </div>
  );
}
