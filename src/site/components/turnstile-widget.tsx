import { useEffect, useRef, useState } from "react";
import { loadTurnstile } from "@/site/turnstile";

/**
 * The Cloudflare Turnstile check for a public form. Loads Cloudflare's script on first render and
 * reports the token through onToken (null when it expires or fails). Tokens are single use: give the
 * component a new `key` after every submission so a fresh check runs.
 */
export function TurnstileWidget({ siteKey, action, onToken }: { siteKey: string; action: string; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !box.current) return;
        widgetId = api.render(box.current, {
          sitekey: siteKey,
          action,
          size: "flexible",
          theme: "light",
          callback: (token) => report.current(token),
          "expired-callback": () => report.current(null),
          "timeout-callback": () => report.current(null),
          "error-callback": () => report.current(null),
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      report.current(null);
      if (widgetId !== undefined) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, action]);

  return (
    <div className="min-w-0">
      <div ref={box} className="min-h-[65px] w-full max-w-[400px]" />
      {failed ? (
        <p role="alert" className="mt-2 text-[13.5px] text-danger">
          The spam check could not load. Check your connection or any content blocker, then reload the page.
        </p>
      ) : null}
    </div>
  );
}
