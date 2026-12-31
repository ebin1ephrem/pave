import { useEffect, useId, useReducer, useRef, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CONSENT_CHANGED_EVENT,
  OPEN_SETTINGS_EVENT,
  browserStorage,
  initialNotice,
  noticeReducer,
  readConsent,
  saveConsent,
} from "@/site/consent";

/** Reopens the settings panel, from anywhere on the public site (the footer link uses it). */
export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

/** The three choices share one look: same size, same style, none filled or highlighted. */
export const CHOICE_BUTTON = "min-w-[96px] flex-1 max-sm:min-h-11 max-sm:min-w-0 max-sm:px-2 max-sm:text-[14px] max-sm:leading-normal sm:flex-none";

/** On a phone the choices stay in view at the notice's foot while its text scrolls under them. */
const CHOICE_ROW = "mt-3 flex flex-wrap gap-2 max-sm:sticky max-sm:-bottom-3 max-sm:-mb-3 max-sm:bg-canvas max-sm:py-2.5";

/**
 * Consent notice for the public site. Asks until a choice is made, and again once it is older
 * than six months (src/site/consent.ts). Google Analytics, the one non-essential purpose, runs only
 * after Accept (src/site/components/site-analytics.tsx). Not modal: the page stays usable while it is open.
 */
export function CookieNotice() {
  const [state, dispatch] = useReducer(noticeReducer, null, () => initialNotice(readConsent(browserStorage())));
  const settingsButton = useRef<HTMLButtonElement>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const region = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const previousView = useRef(state.view);
  const ids = useId();

  // The footer link (or anything else) asks for the settings panel.
  useEffect(() => {
    const open = () => {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dispatch({ type: "open-settings", current: readConsent(browserStorage())?.analytics ?? false });
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  // Marks the page while the notice is open, so the back-to-top button can step aside (index.css).
  useEffect(() => {
    const root = document.documentElement;
    if (state.view === "closed") delete root.dataset.cookieNotice;
    else root.dataset.cookieNotice = "open";
    return () => {
      delete root.dataset.cookieNotice;
    };
  }, [state.view]);

  // The space the notice takes at the bottom of the viewport, so focused items scroll clear of it (index.css).
  useEffect(() => {
    const el = region.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--cookie-notice-space", `${Math.max(0, window.innerHeight - el.getBoundingClientRect().top)}px`);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--cookie-notice-space");
    };
  }, [state.view]);

  // Focus: into the panel when it opens; back to Settings or to where it was opened from when it closes.
  useEffect(() => {
    const was = previousView.current;
    previousView.current = state.view;
    if (state.view === "settings" && was !== "settings") panelHeading.current?.focus();
    if (was === "settings" && state.view === "banner") settingsButton.current?.focus();
    if (was !== "closed" && state.view === "closed") {
      const target = returnFocus.current;
      returnFocus.current = null;
      if (target?.isConnected) target.focus();
    }
  }, [state.view]);

  if (state.view === "closed") return null;

  const decide = (analytics: boolean) => {
    saveConsent(browserStorage(), analytics);
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
    dispatch({ type: "decided" });
  };

  return (
    <div
      ref={region}
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-[560px] rounded-[12px] border border-line bg-canvas p-4 shadow-[var(--shadow-lifted)] max-sm:max-h-[35svh] max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:px-3.5 max-sm:py-3 sm:inset-x-6 sm:bottom-6"
      onKeyDown={(e) => {
        if (e.key === "Escape" && state.view === "settings") {
          e.stopPropagation();
          dispatch({ type: "cancel" });
        }
      }}
    >
      {state.view === "banner" ? (
        <>
          <p className="text-[13.5px] leading-relaxed text-ink max-sm:text-[16px] max-sm:leading-normal">
            This site uses the storage it needs to work. If you accept, we also use Google Analytics to count visits to
            these public pages. It sets cookies that last up to 2 years, and the data goes to Google in the United States.
            Nothing runs unless you accept.
          </p>
          <div className={CHOICE_ROW}>
            <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={() => decide(true)}>
              Accept
            </Button>
            <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={() => decide(false)}>
              Reject
            </Button>
            <Button
              ref={settingsButton}
              size="sm"
              variant="secondary"
              className={CHOICE_BUTTON}
              aria-haspopup="dialog"
              onClick={() => {
                returnFocus.current = null;
                dispatch({ type: "open-settings", current: false });
              }}
            >
              Settings
            </Button>
          </div>
        </>
      ) : (
        <SettingsPanel
          ids={ids}
          headingRef={panelHeading}
          draftAnalytics={state.draftAnalytics}
          onToggle={() => dispatch({ type: "toggle-analytics" })}
          onDecide={decide}
          onCancel={() => dispatch({ type: "cancel" })}
        />
      )}
    </div>
  );
}

/**
 * The settings panel. Accept, Reject, Save and Cancel share one look (equal weight, none filled).
 * Accept and Reject save and close straight away; Save stores the switch as shown; Cancel saves nothing.
 * The same panel opens from the banner and from the footer's "Cookie settings" link.
 */
export function SettingsPanel({
  ids,
  headingRef,
  draftAnalytics,
  onToggle,
  onDecide,
  onCancel,
}: {
  ids: string;
  headingRef?: Ref<HTMLHeadingElement>;
  draftAnalytics: boolean;
  onToggle: () => void;
  onDecide: (analytics: boolean) => void;
  onCancel: () => void;
}) {
  return (
    <div role="dialog" aria-modal="false" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`} ref={headingRef} tabIndex={-1} className="text-[15px] font-medium tracking-[-0.01em]">
        Cookie settings
      </h2>
      <ul className="mt-3 grid gap-3">
        <Purpose
          id={`${ids}-essential`}
          title="Essential"
          body="Keeps the site working, for example remembering this choice and keeping you signed in. Always on."
          checked
          locked
        />
        <Purpose
          id={`${ids}-analytics`}
          title="Analytics"
          body="Google Analytics counts visits to these public pages. It sets cookies (_ga) that last up to 2 years, and the data goes to Google in the United States. It runs only if this is on; turning it off stops it and removes its cookies."
          checked={draftAnalytics}
          onToggle={onToggle}
        />
      </ul>
      <div className={cn(CHOICE_ROW, "sm:mt-4")}>
        <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={() => onDecide(true)}>
          Accept
        </Button>
        <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={() => onDecide(false)}>
          Reject
        </Button>
        <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={() => onDecide(draftAnalytics)}>
          Save
        </Button>
        <Button size="sm" variant="secondary" className={CHOICE_BUTTON} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Purpose({
  id,
  title,
  body,
  checked,
  locked = false,
  onToggle,
}: {
  id: string;
  title: string;
  body: string;
  checked: boolean;
  locked?: boolean;
  onToggle?: () => void;
}) {
  return (
    <li className="flex items-start justify-between gap-4">
      <div>
        <p id={`${id}-label`} className="text-[13.5px] font-medium max-sm:text-[16px]">
          {title}
        </p>
        <p id={`${id}-body`} className="mt-0.5 text-[12.5px] leading-relaxed text-muted max-sm:text-[14px] max-sm:leading-normal">
          {body}
        </p>
      </div>
      {/* 44px tap area around a 40 x 24 track. */}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-body`}
        aria-disabled={locked || undefined}
        onClick={locked ? undefined : onToggle}
        className={cn(
          "-my-2.5 -mr-1 grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full",
          locked ? "cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex h-6 w-10 items-center rounded-full border p-0.5",
            checked ? "border-ink bg-ink" : "border-control bg-subtle",
            locked && "opacity-60",
          )}
        >
          <span
            className={cn(
              "block size-[18px] rounded-full bg-canvas shadow-sm transition-transform duration-[180ms] ease-[var(--ease-out-soft)]",
              checked ? "translate-x-4" : "translate-x-0 border border-control",
            )}
          />
        </span>
      </button>
    </li>
  );
}
