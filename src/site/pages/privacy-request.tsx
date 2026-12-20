import { CheckCircle2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { LegalPending } from "@/components/patterns/legal-pending";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { PRIVACY_REQUEST } from "@/content/consent";
import { PageHero, Section, usePageMeta } from "@/site/components/primitives";
import { TurnstileWidget } from "@/site/components/turnstile-widget";
import { privacyContact } from "@/site/config";
import { failureMessage, HONEYPOT_FIELD, leadHost } from "@/site/demo-request";
import {
  PRIVACY_DETAILS_MAX,
  PRIVACY_THANK_YOU,
  REQUEST_TYPE_LABEL,
  REQUEST_TYPES,
  submitPrivacyRequest,
  validatePrivacyRequest,
  type PrivacyRequest,
  type PrivacyRequestErrors,
} from "@/site/privacy-request";
import { turnstileSiteKey } from "@/site/turnstile";

const EMPTY: PrivacyRequest = { fullName: "", workEmail: "", requestType: "", details: "" };
const fieldId = (key: keyof PrivacyRequest) => `privacy-${key}`;

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1.5 text-[12.5px] text-danger">
      {message}
    </p>
  ) : null;
}

/** The notice line from src/content/consent.ts, outlined as pending in development. */
export function PrivacyRequestNotice() {
  return (
    <LegalPending>
      <p className="text-[13.5px] leading-relaxed text-muted">
        {PRIVACY_REQUEST.noticeBefore}{" "}
        <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
          {PRIVACY_REQUEST.noticeLink}
        </Link>
        .
      </p>
    </LegalPending>
  );
}

/** Shown once the request is stored. No email goes to the requester. */
export function PrivacyRequestSent() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div role="status">
      <CheckCircle2 className="size-6 text-ok" aria-hidden="true" />
      <h2 ref={heading} tabIndex={-1} className="mt-3 text-[22px] tracking-[-0.03em]">
        Request sent
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">{PRIVACY_THANK_YOU}</p>
    </div>
  );
}

export default function PrivacyRequestPage() {
  usePageMeta("Privacy request — PAVE", "Ask Merstra to show, correct, download or delete your data in PAVE, or withdraw your consent.");
  const [form, setForm] = useState<PrivacyRequest>(EMPTY);
  const [errors, setErrors] = useState<PrivacyRequestErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [honeypot, setHoneypot] = useState("");
  const siteKey = turnstileSiteKey();
  const [token, setToken] = useState<string | null>(null);
  // Each check's token works once: a new attempt number remounts the widget for a fresh check.
  const [attempt, setAttempt] = useState(0);
  const [checkPending, setCheckPending] = useState(false);
  // Only a role mailbox is offered when sending fails, never a person's own address.
  const failure = failureMessage(privacyContact());

  const focusFirst = (found: PrivacyRequestErrors) => {
    const first = Object.keys(found)[0] as keyof PrivacyRequest | undefined;
    if (first) document.getElementById(fieldId(first))?.focus();
    return Boolean(first);
  };
  const set = <K extends keyof PrivacyRequest>(key: K, value: PrivacyRequest[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const err = (key: keyof PrivacyRequest) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${fieldId(key)}-error` : undefined,
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validatePrivacyRequest(form);
    setErrors(found);
    if (focusFirst(found)) return;
    if (siteKey && !token) return setCheckPending(true);
    setCheckPending(false);
    setStatus("sending");
    const result = await submitPrivacyRequest(form, {
      honeypot,
      language: navigator.language || null,
      utm: {},
      turnstileToken: token ?? "",
    });
    if (result.ok) return setStatus("sent");
    setToken(null);
    setAttempt((n) => n + 1);
    if (result.errors) {
      setErrors(result.errors);
      setStatus("idle");
      focusFirst(result.errors);
      return;
    }
    setStatus("failed");
  };

  return (
    <>
      <PageHero
        eyebrow="Privacy"
        title="Privacy request"
        lede="Ask to see, correct, download or delete your data in PAVE, or to withdraw your consent. We reply by email."
      />
      <Section>
        {import.meta.env.DEV ? (
          <p role="note" className="mb-8 rounded-[10px] border border-dashed border-warn/60 bg-subtle px-4 py-3 text-[13.5px] leading-relaxed">
            Development build: this form sends to the test project at {leadHost()}. Nothing is sent to the real team.
            {siteKey ? null : " VITE_TURNSTILE_SITE_KEY is not set, so the spam check is skipped here and the server will refuse the form."}
          </p>
        ) : null}
        <div className="max-w-[560px]">
          {status === "sent" ? (
            <PrivacyRequestSent />
          ) : (
            <form onSubmit={onSubmit} noValidate aria-label="Privacy request" className="grid gap-5">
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
              <div>
                <Label htmlFor={fieldId("requestType")}>What are you asking for? *</Label>
                <Select id={fieldId("requestType")} value={form.requestType} onChange={(e) => set("requestType", e.target.value)} {...err("requestType")}>
                  <option value="">Choose one</option>
                  {REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {REQUEST_TYPE_LABEL[t]}
                    </option>
                  ))}
                </Select>
                <FieldError id={`${fieldId("requestType")}-error`} message={errors.requestType} />
              </div>
              <div>
                <Label htmlFor={fieldId("details")}>Details (optional)</Label>
                <Textarea
                  id={fieldId("details")}
                  className="max-sm:resize-none"
                  maxLength={PRIVACY_DETAILS_MAX}
                  value={form.details}
                  onChange={(e) => set("details", e.target.value)}
                  {...err("details")}
                />
                <FieldError id={`${fieldId("details")}-error`} message={errors.details} />
              </div>
              {/* Honeypot: hidden from people and screen readers; bots that fill every field reveal themselves. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor={`privacy-${HONEYPOT_FIELD}`}>Leave this field empty</label>
                <input
                  id={`privacy-${HONEYPOT_FIELD}`}
                  name={HONEYPOT_FIELD}
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <PrivacyRequestNotice />

              {siteKey ? (
                <div data-turnstile="privacy_request">
                  <TurnstileWidget
                    key={attempt}
                    siteKey={siteKey}
                    action="privacy_request"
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
                  {status === "sending" ? "Sending…" : "Send request"}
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
      </Section>
    </>
  );
}
