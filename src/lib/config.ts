/** The two public values the browser needs to reach Supabase. Both must be set at build time. */
export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

/** Reads and checks the VITE_ variables. Throws one clear error naming every missing or invalid one. */
export function readSupabaseEnv(env: Record<string, unknown>): SupabaseEnv {
  const get = (k: string) => (typeof env[k] === "string" ? (env[k] as string).trim() : "");
  const url = get("VITE_SUPABASE_URL").replace(/\/+$/, "");
  const publishableKey = get("VITE_SUPABASE_PUBLISHABLE_KEY");
  const missing = [!url && "VITE_SUPABASE_URL", !publishableKey && "VITE_SUPABASE_PUBLISHABLE_KEY"].filter(Boolean);
  if (missing.length) {
    throw new Error(`PAVE is missing ${missing.join(" and ")}. Copy .env.example to .env.local and fill in the project's values.`);
  }
  if (!/^https?:\/\/[^/\s]+$/.test(url)) throw new Error("VITE_SUPABASE_URL must be the project address, e.g. https://<project-ref>.supabase.co.");
  return { url, publishableKey };
}
