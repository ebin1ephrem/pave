// Shared wording helpers for every email the functions send (pave and lead). No imports and no
// Deno or Vite globals, so the tests and the browser-free functions run the same code.

/** The closing line of every email. */
export const EMAIL_CLOSING = "PAVE, Venture Progression Assessment Framework";
/** The legal owner, named only as such: the same line as the site footer and the PDFs. */
export const EMAIL_OWNER_LINE = "© 2026 Merstra Foundation";
/** What every email ends with, after a blank line. */
export const EMAIL_FOOTER = `\n\n${EMAIL_CLOSING}\n${EMAIL_OWNER_LINE}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/**
 * A date as people read it in an email: "26 Dec 2026" (day, short month, year), never an ISO date
 * or a timestamp. Takes a calendar date ("2026-12-26") or a timestamp ("2026-12-26T20:15:00Z",
 * "2026-12-26 20:15:00+00"); a timestamp gives the calendar date it is written with, so no time
 * zone can move the day. Empty for a missing value. Anything that is not a date is returned trimmed,
 * as it was.
 */
export function emailDate(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v);
  if (!m) return v;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Reject impossible dates such as 2026-02-30 instead of printing them.
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return v;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/**
 * The first word of a person's name, for "Hello Asha,". Null when there is no usable name: missing,
 * empty, only spaces, or anything that looks like an email address (never put one in a greeting).
 */
export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first || first.includes("@") || first === "undefined" || first === "null") return null;
  return first;
}

/** "Hello Asha,\n\n" with a usable first name, otherwise exactly "Hello,\n\n". */
export function greetingLine(name: string | null | undefined): string {
  const first = firstName(name);
  return `Hello${first ? ` ${first}` : ""},\n\n`;
}
