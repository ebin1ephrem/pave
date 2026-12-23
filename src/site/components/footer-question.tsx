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
import { FOOTER_STEPS, LAST_STEP, firstErrorField, moveBack, moveForward, stepErrors, stepLabel, stepOf, stepProgress } from "@/site/footer-steps";
import { turnstileSiteKey } from "@/site/turnstile";

const EMPTY: FooterQuestion = { fullName: "", workEmail: "", message: "", consent: false };

/**
 * "Ask a question" in the footer, in three steps: the question, who you are, then consent and send
 * (src/site/footer-steps.ts). The form, and with it the Turnstile check and Cloudflare's script,
 * exists only while it is open, and the check only on the last step: ordinary page views load
 * nothing from Cloudflare. Focus moves to the first field on open, to each new step's heading (or
 * the first error), and back to the button on close (or Escape).
 */
export function FooterQuestionForm({ defaultOpen = false, defaultStep = 0 }: { defaultOpen?: boolean; /** For tests: the step to open on. */ defaultStep?: number }) {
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
      {open ? <QuestionPanel id={panelId} onClose={() => setOpen(false)} defaultStep={defaultStep} /> : null}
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

function QuestionPanel({ id, onClose, defaultStep = 0 }: { id: string; onClose: () => void; defaultStep?: number }) {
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
  const thanksRef = useRef<HTMLHeadingElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(defaultStep);
  // Which way the step moved, for the direction of the slide (index.css, "Footer question steps").
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  // Where focus goes after the next render: a field, the step's heading, or nowhere.
  const [focusTarget, setFocusTarget] = useState<{ to: keyof FooterQuestion | "heading"; n: number } | null>(null);

  const fieldId = (key: keyof FooterQuestion) => `footer-q-${key}`;
  const headingId = `${id}-step-heading`;

  // On open, the first field of the first step.
  useEffect(() => {
    const first = FOOTER_STEPS[defaultStep]!.fields[0]!;
    document.getElementById(fieldId(first))?.focus();
  }, [defaultStep]);
  useEffect(() => {
    if (status === "sent") thanksRef.current?.focus();
  }, [status]);
  // After each step change or failed check: the first field with an error, else the new step's heading.
  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.to === "heading") headingRef.current?.focus();
    else document.getElementById(fieldId(focusTarget.to))?.focus();
  }, [focusTarget]);

  const focus = (to: keyof FooterQuestion | "heading") => setFocusTarget((t) => ({ to, n: (t?.n ?? 0) + 1 }));
  const goTo = (next: number, to: keyof FooterQuestion | "heading") => {
    if (next !== step) setDirection(next > step ? "forward" : "back");
    setStep(next);
    focus(to);
  };
  /** Shows these errors on the step of the first one, and focuses that field. */
  const showErrors = (found: FooterQuestionErrors) => {
    setErrors(found);
    const first = firstErrorField(found);
    if (first) goTo(stepOf(first), first);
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

  // Next, Send, and Enter in a field all submit the form; only the last step sends it.
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const move = moveForward(form, step);
    if (move.type === "stay") {
      showErrors(stepErrors(form, stepOf(move.focus)));
      return;
    }
    if (move.type === "advance") {
      setErrors({});
      goTo(move.step, "heading");
      return;
    }
    if (showErrors(validateFooterQuestion(form))) return;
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
      setStatus("idle");
      showErrors(result.errors as FooterQuestionErrors);
      return;
    }
    setStatus("failed");
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };
  // Enter makes a new line in the question; Ctrl+Enter (Cmd+Enter on a Mac) moves on, like Next.
  const onMessageKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  };

  const current = FOOTER_STEPS[step]!;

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
            {/* Read out when the step changes; the visible part is "Step 2 of 3". */}
            <p aria-live="polite" aria-atomic="true" className="text-[12.5px] text-muted" data-step-status>
              {stepLabel(step)}
              <span className="sr-only">: {current.title}</span>
            </p>
            <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-line">
              <div className="footer-progress-fill h-full rounded-full bg-accent" style={{ width: `${stepProgress(step)}%` }} />
            </div>
          </div>

          {/* Only the current step is in the page, so Tab never reaches a hidden field. */}
          <div key={step} data-direction={direction} className="footer-step grid gap-4">
            <h2 ref={headingRef} id={headingId} tabIndex={-1} className="text-[14px] font-medium outline-none">
              {current.title}
            </h2>

            {step === 0 ? (
              <div>
                <Label htmlFor={fieldId("message")}>Your question *</Label>
                <Textarea
                  id={fieldId("message")}
                  className="max-sm:resize-none"
                  maxLength={FOOTER_MESSAGE_MAX}
                  value={form.message}
                  onChange={(e) => set("message", e.target.value)}
                  onKeyDown={onMessageKeyDown}
                  {...err("message")}
                />
                <FieldError id={`${fieldId("message")}-error`} message={errors.message} />
              </div>
            ) : null}

            {step === 1 ? (
              <>
                <div>
                  <Label htmlFor={fieldId("workEmail")}>Email *</Label>
                  <Input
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
              </>
            ) : null}

            {step === LAST_STEP ? (
              <>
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
              </>
            ) : null}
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
            <div className="flex flex-wrap gap-2">
              {step > 0 ? (
                <Button type="button" variant="secondary" onClick={() => goTo(moveBack(step), "heading")} disabled={status === "sending"}>
                  Back
                </Button>
              ) : null}
              {step < LAST_STEP ? (
                <Button type="submit">Next</Button>
              ) : (
                <Button type="submit" disabled={status === "sending"}>
                  {status === "sending" ? "Sending…" : "Send question"}
                </Button>
              )}
            </div>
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
