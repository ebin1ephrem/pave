import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { hasGaCookies, nextAnalyticsStep, readMeasurementId } from "@/site/analytics-gate";
import { analyticsAllowed, browserStorage, CONSENT_CHANGED_EVENT } from "@/site/consent";

/** Read once at build time. Empty or missing: this component never loads anything. */
const MEASUREMENT_ID = readMeasurementId(import.meta.env);

/**
 * Google Analytics on the public site, rendered only by SiteLayout. The loader
 * (src/site/analytics.ts) is fetched only after Accept and only with a measurement ID; before
 * that, after Reject and without an ID, nothing is requested and nothing is stored.
 */
export function SiteAnalytics() {
  const { pathname } = useLocation();
  const [allowed, setAllowed] = useState(() => analyticsAllowed(browserStorage()));
  const loaded = useRef(false);

  // The cookie notice says when the choice changes (Accept, Reject, Save).
  useEffect(() => {
    const update = () => setAllowed(analyticsAllowed(browserStorage()));
    window.addEventListener(CONSENT_CHANGED_EVENT, update);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, update);
  }, []);

  useEffect(() => {
    const id = MEASUREMENT_ID;
    const step = nextAnalyticsStep({ id, allowed, loaded: loaded.current, hasCookies: hasGaCookies(document.cookie) });
    if (step === "none" || !id) return;
    let cancelled = false;
    void import("@/site/analytics").then((ga) => {
      if (cancelled) return;
      if (step === "start") {
        ga.startAnalytics(window as never, document as never, id);
        loaded.current = true;
        ga.trackPage(window as never, document as never, id, window.location.origin, pathname);
      } else {
        ga.stopAnalytics(window as never, document as never, id, window.location.hostname);
        loaded.current = false;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [allowed, pathname]);

  // Leaving the public site (to sign-in or the app) switches sending off.
  useEffect(
    () => () => {
      const id = MEASUREMENT_ID;
      if (id && loaded.current) void import("@/site/analytics").then((ga) => ga.pauseAnalytics(window as never, id));
    },
    [],
  );

  return null;
}
