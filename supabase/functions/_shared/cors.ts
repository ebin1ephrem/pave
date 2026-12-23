// CORS: only origins named in ALLOWED_ORIGINS are reflected. No wildcard.

const BASE = {
  // x-region: the browser asks Supabase to run the function in the database's region (VITE_FUNCTION_REGION).
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-dispatch-secret, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
};

/** Reads a comma-separated list of origins. Trims spaces and trailing slashes, drops empty entries. */
export function parseOrigins(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
      .filter(Boolean),
  );
}

/** True when the request's Origin header is on the list (exact match, case-insensitive). */
export function isAllowedOrigin(origin: string | null | undefined, allowed: Set<string>): boolean {
  return typeof origin === "string" && allowed.has(origin.trim().toLowerCase());
}

/** CORS headers for one request: the origin is echoed back only if it is allowed. */
export function corsHeaders(origin: string | null | undefined, allowed: Set<string>): Record<string, string> {
  return isAllowedOrigin(origin, allowed) ? { ...BASE, "Access-Control-Allow-Origin": origin!.trim() } : { ...BASE };
}
