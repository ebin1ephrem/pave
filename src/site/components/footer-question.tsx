import { CheckCircle2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Pending } from "@/site/components/primitives";
import { TurnstileWidget } from "@/site/components/turnstile-widget";
import {
  failureMessage,
  FOOTER_MESSAGE_MAX,
  type FooterQuestion,
  type FooterQuestionErrors,
  HONEYPOT_FIELD,
  submitFooterQuestion,
  utmFrom,
  validateFooterQuestion,
} from "@/site/demo-request";
import { turnstileSiteKey } from "@/site/turnstile";

const EMPTY: FooterQuestion = { fullName: "", workEmail: "", message: "", consent: false };

/**
 * "Ask a question" in the footer. The form, and with it the Turnstile check and Cloudflare's
 * script, exists only while it is open: ordinary page views load nothing from Cloudflare.
 * Focus moves to the first field on open and back to the button on close (or Escape).
 */
export function FooterQuestionForm({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(defaultOpen);
  const panelId = useId();

  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <div className="mt-6">
      <Button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="border-white/15 bg-transparent text-on-dark hover:bg-white/5"
      >
        Ask a question
      </Button>
      {open ? <QuestionPanel id={panelId} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1.5 text-[12.5px] text-danger">
      {message}
    </p>
  ) : null;
}

function QuestionPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const [form, setForm] = useState<FooterQuestion>(EMPTY);
  const [errors, setErrors] = useState<FooterQuestionErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [honeypot, setHoneypot] = useState("");
  const siteKey = turnstileSiteKey();
  const [token, setToken] = useState<string | null>(null);
  // Each check's token works once: a new attempt number remounts the widget for a fresh check.
  const [attempt, setAttempt] = useState(0);
  const [checkPending, setCheckPending] = useState(false);
  const failure = failureMessage();
  const emailRef = useRef<HTMLInputElement>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => emailRef.current?.focus(), []);
  useEffect(() => {
    if (status === "sent") thanksRef.current?.focus();
  }, [status]);

  const fieldId = (key: keyof FooterQuestion) => `footer-q-${key}`;
  const focusFirst = (found: FooterQuestionErrors) => {
    const first = Object.keys(found)[0] as keyof FooterQuestion | undefined;
    if (first) document.getElementById(fieldId(first))?.focus();
    return Boolean(first);
  };
  const set = <K extends keyof FooterQuestion>(key: K, value: FooterQuestion[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const err = (key: keyof FooterQuestion) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${fieldId(key)}-error` : undefined,
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateFooterQuestion(form);
    setErrors(found);
    if (focusFirst(found)) return;
    if (siteKey && !token) return setCheckPending(true);
    setCheckPending(false);
    setStatus("sending");
    const result = await submitFooterQuestion(form, {
      honeypot,
      language: navigator.language || null,
      utm: utmFrom(window.location.search),
      turnstileToken: token ?? "",
    });
    if (result.ok) return setStatus("sent");
    setToken(null);
    setAttempt((n) => n + 1);
    if (result.errors) {
      const back = result.errors as FooterQuestionErrors;
      setErrors(back);
      setStatus("idle");
      focusFirst(back);
      return;
    }
    setStatus("failed");
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  return (
    <div
      id={id}
      onKeyDown={onKeyDown}
      // A light card inside the dark footer: put back the light line colour and the ink focus outline
      // that the footer's .on-dark rules replace, so fields and focus stay clearly visible.
      className="mt-4 rounded-[16px] bg-canvas px-4 py-5 text-ink [--color-line:#e7e7e7] max-sm:-mx-5 max-sm:rounded-none sm:p-6 [&_:focus-visible]:outline-ink"
    >
      {status === "sent" ? (
        <div role="status">
          <CheckCircle2 className="size-6 text-ok" aria-hidden="true" />
          <h2 ref={thanksRef} tabIndex={-1} className="mt-3 text-[20px] tracking-[-0.03em] outline-none">
            Thank you.
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">We have your question and will reply by email.</p>
          <Button type="button" variant="secondary" className="mt-5" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate aria-label="Ask a question" className="grid gap-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[15px] font-medium">Ask a question</p>
            <button
              type="button"
              onClick={onClose}
              className="-mt-2 -mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Close the question form</span>
            </button>
          </div>
          <div>
            <Label htmlFor={fieldId("workEmail")}>Email *</Label>
            <Input
              ref={emailRef}
              id={fieldId("workEmail")}
              type="email"
              autoComplete="email"
              value={form.workEmail}
              onChange={(e) => set("workEmail", e.target.value)}
              {...err("workEmail")}
            />
            <FieldError id={`${fieldId("workEmail")}-error`} message={errors.workEmail} />
          </div>
          <div>
            <Label htmlFor={fieldId("fullName")}>Name (optional)</Label>
            <Input id={fieldId("fullName")} autoComplete="name" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} {...err("fullName")} />
            <FieldError id={`${fieldId("fullName")}-error`} message={errors.fullName} />
          </div>
          <div>
            <Label htmlFor={fieldId("message")}>Your question *</Label>
            <Textarea
              id={fieldId("message")}
              className="max-sm:resize-none"
              maxLength={FOOTER_MESSAGE_MAX}
              value={form.message}
              onChange={(e) => set("message", e.target.value)}
              {...err("message")}
            />
            <FieldError id={`${fieldId("message")}-error`} message={errors.message} />
          </div>
          {/* Honeypot: hidden from people and screen readers; bots that fill every field reveal themselves. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor={`footer-q-${HONEYPOT_FIELD}`}>Leave this field empty</label>
            <input
              id={`footer-q-${HONEYPOT_FIELD}`}
              name={HONEYPOT_FIELD}
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
          <div>
            <label className="flex min-h-11 items-start gap-3 text-[13.5px] leading-relaxed">
              <input
                id={fieldId("consent")}
                type="checkbox"
                className="mt-1 size-4 shrink-0 accent-ink"
                checked={form.consent}
                onChange={(e) => set("consent", e.target.checked)}
                {...err("consent")}
              />
              <Pending note="Footer form consent wording with legal">
                <span>
                  I agree to Merstra replying to my question by email. See our{" "}
                  <Link to="/privacy" className="underline underline-offset-2">
                    Privacy Policy
                  </Link>
                  . *
                </span>
              </Pending>
            </label>
            <FieldError id={`${fieldId("consent")}-error`} message={errors.consent} />
          </div>

          {siteKey ? (
            <div data-turnstile="footer">
              <TurnstileWidget
                key={attempt}
                siteKey={siteKey}
                action="footer"
                onToken={(t) => {
                  setToken(t);
                  if (t) setCheckPending(false);
                }}
              />
              {checkPending ? (
                <p role="alert" className="mt-2 text-[13.5px] text-danger">
                  Please wait for the spam check above to finish, then send the form again.
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <Button type="submit" disabled={status === "sending"}>
              {status === "sending" ? "Sending…" : "Send question"}
            </Button>
            {status === "failed" ? (
              <p role="alert" className="mt-3 text-[13.5px] text-danger">
                {failure.text}
                {failure.email ? (
                  <>
                    {" "}
                    <a href={`mailto:${failure.email}`} className="underline underline-offset-2">
                      {failure.email}
                    </a>
                    .
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );
}
