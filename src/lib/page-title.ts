import { useEffect } from "react";

/** The browser tab title for a page: "<page name> | PAVE" (WCAG 2.4.2). */
export function pageTitle(name: string): string {
  return `${name} | PAVE`;
}

/**
 * Sets the document title to "<name> | PAVE" while the page is shown. `null` leaves the title
 * alone, for a wrapper whose page inside sets its own. Use the page's heading, never a startup's or
 * a person's name.
 */
export function usePageTitle(name: string | null) {
  useEffect(() => {
    if (name !== null) document.title = pageTitle(name);
  }, [name]);
}
