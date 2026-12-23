// Keeps visitors' and users' email addresses out of logs and stored error details.

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** "asha.rao@example.org" -> "a***@example.org". Anything that is not an address becomes "***". */
export function maskEmail(email: string | null | undefined): string {
  const s = (email ?? "").trim();
  const at = s.lastIndexOf("@");
  if (at < 1) return "***";
  return `${s[0]}***@${s.slice(at + 1)}`;
}

/** Masks every email address found in a piece of text, e.g. a provider's error response. */
export function redactEmails(text: string): string {
  return text.replace(EMAIL_IN_TEXT, (m) => maskEmail(m));
}
