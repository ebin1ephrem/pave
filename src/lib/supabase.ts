import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./config";

// These two values are public by design: they ship to every browser. Row-level security protects
// the data, not secrecy of the key. There are no built-in defaults: a build must name its project
// through VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or it stops here with a clear error.
const { url, publishableKey } = readSupabaseEnv(import.meta.env);

export const SUPABASE_URL = url;

export const supabase: SupabaseClient = createClient(url, publishableKey);

export const SUPABASE_PROJECT_REF = new URL(url).hostname.split(".")[0];
