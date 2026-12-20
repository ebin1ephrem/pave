import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Notice } from "@/components/patterns/notice";
import { Button } from "@/components/ui/button";
import { PageHero, Section, usePageMeta } from "@/site/components/primitives";
import { NO_TOKEN_TEXT, stopReminders, tokenFrom, UNSUBSCRIBED_TEXT } from "@/site/unsubscribe";

type Status = "ready" | "sending" | "done" | "failed";

/**
 * Where "Stop these reminders" in a reminder email leads. The token is read from the link and the
 * address bar is cleaned straight away. Reminders stop only when the person presses the button, so
 * a mail scanner that opens links cannot turn them off. Nothing is stored on the device.
 */
export default function Unsubscribe({ initialToken }: { initialToken?: string | null }) {
  usePageMeta("Stop reminder emails — PAVE", "Stop PAVE reminder emails.");
  const [token] = useState<string | null>(() =>
    initialToken !== undefined ? initialToken : typeof window === "undefined" ? null : tokenFrom(window.location.hash, window.location.search),
  );
  const [status, setStatus] = useState<Status>("ready");
  const [message, setMessage] = useState("");
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    // Keep the token out of the browser history and anything copied from the address bar.
    if (typeof window !== "undefined" && (window.location.hash || window.location.search)) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    if (status === "done" || status === "failed") result.current?.focus();
  }, [status]);

  const onStop = async () => {
    if (!token) return;
    setStatus("sending");
    const r = await stopReminders(token);
    setMessage(r.message);
    setStatus(r.ok ? "done" : "failed");
  };

  return (
    <>
      <PageHero eyebrow="Email settings" title="Stop reminder emails" />
      <Section>
        <div className="grid max-w-[62ch] gap-5">
          {!token ? (
            <Notice tone="error">{NO_TOKEN_TEXT}</Notice>
          ) : status === "done" ? (
            <p ref={result} tabIndex={-1} role="status" className="rounded-[8px] border border-ok/30 bg-ok/5 px-4 py-3 text-[15px] text-ok outline-none">
              {UNSUBSCRIBED_TEXT}
            </p>
          ) : (
            <>
              <p className="text-[15px] leading-relaxed">
                Press the button to stop PAVE reminder emails about due and overdue checkpoints. Invitations and other messages about
                your assessment still arrive. You can turn reminders back on any time under Email settings when you sign in.
              </p>
              <div>
                <Button type="button" disabled={status === "sending"} onClick={() => void onStop()}>
                  {status === "sending" ? "Stopping…" : "Stop reminder emails"}
                </Button>
              </div>
              {status === "failed" ? (
                <p ref={result} tabIndex={-1} role="alert" className="rounded-[8px] border border-danger/30 bg-danger/5 px-4 py-3 text-[14px] text-danger outline-none">
                  {message}
                </p>
              ) : null}
            </>
          )}
          <p className="text-[14px] text-muted">
            <Link to="/sign-in" className="underline underline-offset-2 hover:text-ink">Sign in to PAVE</Link> to see all your email settings.
          </p>
        </div>
      </Section>
    </>
  );
}
