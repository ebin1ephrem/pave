// The site that links in emails point to. It comes from env SITE_URL only, never from the request,
// so a caller cannot make an invitation link point somewhere else.

/** Checks SITE_URL: https, or http on localhost; no path, query or credentials. Returns it without a trailing slash. */
export function siteFromEnv(value: string | null | undefined): string {
  const raw = (value ?? "").trim().replace(/\/+$/, "");
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("SITE_URL is not set to a valid address.");
  }
  const local = u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  if (!(u.protocol === "https:" || local) || u.username || u.password || u.pathname !== "/" || u.search || u.hash) {
    throw new Error("SITE_URL must be an https origin (or http://localhost) with no path.");
  }
  return u.origin;
}
