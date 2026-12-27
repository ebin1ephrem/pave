// Validation for the public site's demo form. The browser (src/site/demo-request.ts re-exports this)
// and the "lead" server function run the same code. No imports and no Deno or Vite globals.

export const ORG_TYPES = [
  "Incubator",
  "Accelerator",
  "University",
  "Government or donor program",
  "Investor",
  "Other",
] as const;

export const VOLUMES = ["Up to 25", "26–100", "101–500", "More than 500"] as const;

/** Name of the hidden form field. People never see or fill it; bots that fill every field do. */
export const HONEYPOT_FIELD = "website";

export interface DemoRequest {
  fullName: string;
  workEmail: string;
  organisation: string;
  role: string;
  orgType: string;
  country: string;
  /** Optional: a phone or WhatsApp number, for people who prefer a call. Never required. */
  phone: string;
  volume: string;
  message: string;
  consent: boolean;
}

export type DemoErrors = Partial<Record<keyof DemoRequest, string>>;

/** Phone or WhatsApp number: 6 to 20 characters, digits, spaces, +, -, and round brackets, with at least one digit. */
export const PHONE_MIN = 6;
export const PHONE_MAX = 20;
const PHONE = /^[0-9 +\-()]+$/;
export const PHONE_INVALID = "Please enter a phone number (digits, spaces, +, - and brackets only), or leave this empty.";

/**
 * Loose check of the optional phone field. Empty (or only spaces) is always fine: the number is never
 * needed to send the form. Otherwise the trimmed value must be 6 to 20 characters from the allowed set.
 */
export function validPhone(raw: string): boolean {
  const v = (raw ?? "").trim();
  if (!v) return true;
  return v.length >= PHONE_MIN && v.length <= PHONE_MAX && PHONE.test(v) && /\d/.test(v);
}

/** Longest accepted value per field, matching the database's limits. */
export const MAX_LENGTH: Record<Exclude<keyof DemoRequest, "consent">, number> = {
  fullName: 200,
  workEmail: 254,
  organisation: 200,
  role: 200,
  orgType: 100,
  country: 100,
  phone: PHONE_MAX,
  volume: 100,
  message: 5000,
};

const REQUIRED = "This field is required.";
const TOO_LONG = "Please shorten this.";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field errors, in form order, using the wording from the site copy. */
export function validateDemoRequest(r: DemoRequest): DemoErrors {
  const e: DemoErrors = {};
  const long = (k: keyof typeof MAX_LENGTH) => (r[k] ?? "").length > MAX_LENGTH[k];
  if (!r.fullName.trim()) e.fullName = REQUIRED;
  else if (long("fullName")) e.fullName = TOO_LONG;
  if (!EMAIL.test(r.workEmail.trim()) || long("workEmail")) e.workEmail = "Please enter your work email.";
  if (!r.organisation.trim()) e.organisation = REQUIRED;
  else if (long("organisation")) e.organisation = TOO_LONG;
  if (!r.role.trim()) e.role = REQUIRED;
  else if (long("role")) e.role = TOO_LONG;
  if (!(ORG_TYPES as readonly string[]).includes(r.orgType)) e.orgType = "Please choose an organisation type.";
  if (!r.country.trim()) e.country = REQUIRED;
  else if (long("country")) e.country = TOO_LONG;
  if (!validPhone(r.phone)) e.phone = PHONE_INVALID;
  if (r.volume && !(VOLUMES as readonly string[]).includes(r.volume)) e.volume = "Please choose one of the options.";
  if (long("message")) e.message = TOO_LONG;
  if (r.consent !== true) e.consent = REQUIRED;
  return e;
}
