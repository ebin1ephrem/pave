// The public privacy request form (/privacy-request). The browser (src/site/privacy-request.ts
// re-exports this) and the "lead" server function run the same checks. No imports and no Deno or
// Vite globals.

/** What a person can ask for. Matches the check on public.leads.request_type. */
export const REQUEST_TYPES = ["access", "correct", "download", "delete", "withdraw_consent"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

/** The choices on the form, in form order. */
export const REQUEST_TYPE_LABEL: Record<RequestType, string> = {
  access: "See the data you hold about me",
  correct: "Correct my data",
  download: "Download a copy of my data",
  delete: "Delete my data",
  withdraw_consent: "Withdraw my consent",
};

/** Short words for the staff email subject: "Privacy request (delete): …". */
export const REQUEST_TYPE_SHORT: Record<RequestType, string> = {
  access: "access",
  correct: "correct",
  download: "download",
  delete: "delete",
  withdraw_consent: "withdraw consent",
};

/**
 * Version of the notice line shown on the form (src/content/consent.ts, PRIVACY_REQUEST.notice).
 * The server stores it in leads.consent_version. Change it whenever that line changes.
 */
export const PRIVACY_REQUEST_NOTICE_VERSION = "privacy-request-notice-1";

export const PRIVACY_DETAILS_MAX = 5000;
export const PRIVACY_NAME_MAX = 200;

export interface PrivacyRequest {
  fullName: string;
  workEmail: string;
  requestType: string;
  details: string;
}

export type PrivacyRequestErrors = Partial<Record<keyof PrivacyRequest, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isRequestType = (v: unknown): v is RequestType => typeof v === "string" && (REQUEST_TYPES as readonly string[]).includes(v);

/** Field errors, in form order. Name and details are optional; details may be up to 5,000 characters. */
export function validatePrivacyRequest(r: PrivacyRequest): PrivacyRequestErrors {
  const e: PrivacyRequestErrors = {};
  if (r.fullName.length > PRIVACY_NAME_MAX) e.fullName = "Please shorten this.";
  if (!EMAIL.test(r.workEmail.trim()) || r.workEmail.length > 254) e.workEmail = "Please enter your email.";
  if (!isRequestType(r.requestType)) e.requestType = "Please choose what you are asking for.";
  if (r.details.length > PRIVACY_DETAILS_MAX) e.details = "Please shorten this.";
  return e;
}
