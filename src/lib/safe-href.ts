/**
 * A link that is safe to put in an href or open in a new window: an http or https URL, trimmed.
 * Anything else (javascript:, data:, a relative path, text that is not a URL) gives null, so the
 * caller shows plain text or no link. The database refuses other schemes too
 * (20261222120000_security_fixes.sql); this also covers rows stored before that check.
 */
export function safeHref(raw: string | null | undefined): string | null {
  const s = raw?.trim();
  if (!s || /\s/.test(s) || !/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? s : null;
  } catch {
    return null;
  }
}
