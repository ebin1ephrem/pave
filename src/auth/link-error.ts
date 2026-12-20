/**
 * A sign-in link that has expired or was already used comes back to /sign-in with an auth error in
 * the URL: `#error=…&error_code=…&error_description=…`, or the same in the query. The sign-in page
 * shows its own sentence for it, never the raw description, and then takes the error out of the URL.
 */
export const LINK_EXPIRED = "That link has expired or was already used. Enter your email for a new one.";

const ERROR_KEYS = ["error", "error_code", "error_description"] as const;

const params = (part: string) => new URLSearchParams(part.replace(/^[#?]/, ""));
const carriesError = (p: URLSearchParams) => ERROR_KEYS.some((k) => p.has(k));

/** True when the hash or the query of the address carries an auth error. */
export function hasAuthLinkError(hash: string, search: string): boolean {
  return carriesError(params(hash)) || carriesError(params(search));
}

/**
 * The same address without the auth error: the error keys leave the query (anything else in it
 * stays), and a hash that carried the error is dropped whole, since the auth server wrote all of it.
 */
export function withoutAuthError(hash: string, search: string): { hash: string; search: string } {
  const query = params(search);
  for (const k of ERROR_KEYS) query.delete(k);
  const rest = query.toString();
  return { hash: carriesError(params(hash)) ? "" : hash, search: rest ? `?${rest}` : "" };
}
