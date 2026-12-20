// The Supabase region header for calls to the pave and lead server functions. Every browser call to
// those functions gets its headers from here (paveCall, the site's lead forms, the unsubscribe page).
//
// VITE_FUNCTION_REGION (optional, build time, not secret): a Supabase region code such as
// "eu-west-1". When it is set, each call sends "x-region: <code>", so the function runs in the
// same region as the database instead of the one nearest the visitor, and every database call
// inside it stays short. When it is unset (or not a region code), nothing is sent, as before.

const REGION = /^[a-z]{2}-[a-z]+-\d$/;

/** The configured region code, or null when it is unset or not shaped like one. */
export function functionRegion(env: Record<string, unknown> = import.meta.env): string | null {
  const v = typeof env.VITE_FUNCTION_REGION === "string" ? env.VITE_FUNCTION_REGION.trim().toLowerCase() : "";
  return REGION.test(v) ? v : null;
}

/** The headers for one call to a server function: `base`, plus x-region when a region is set. */
export function functionHeaders(base: Record<string, string>, env: Record<string, unknown> = import.meta.env): Record<string, string> {
  const region = functionRegion(env);
  return region ? { ...base, "x-region": region } : { ...base };
}
