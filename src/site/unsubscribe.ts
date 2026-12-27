// The /unsubscribe page's logic: read the token from the "Stop these reminders" link and send it
// to the pave function's public unsubscribe_reminders action. Nothing is stored on the device.

import { readSupabaseEnv } from "@/lib/config";
import { functionHeaders } from "@/lib/function-region";

/** The pave server function, on the project named by VITE_SUPABASE_URL. */
export function paveEndpoint(env: Record<string, unknown> = import.meta.env): string {
  return `${readSupabaseEnv(env).url}/functions/v1/pave`;
}

/** The token from "#token=..." (what reminder emails link to), or from "?token=..."; null when there is none. */
export function tokenFrom(hash: string, search = ""): string | null {
  for (const part of [hash.replace(/^#/, ""), search.replace(/^\?/, "")]) {
    const t = new URLSearchParams(part).get("token")?.trim();
    if (t) return t;
  }
  return null;
}

export const UNSUBSCRIBED_TEXT =
  "You will no longer get reminder emails. Invitations and other messages about your assessment still arrive.";
export const NO_TOKEN_TEXT = "This link is not complete. Open the Stop these reminders link from a reminder email again, or sign in to PAVE and change it under Email settings.";
export const FAILED_TEXT = "We could not stop your reminders. Try the link again later, or sign in to PAVE and change it under Email settings.";

export type StopResult = { ok: true; message: string } | { ok: false; message: string };

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Posts the token. ok on a 2xx answer; otherwise the server's own plain message, or a generic one. */
export async function stopReminders(token: string, fetchFn: Fetch = fetch, endpoint = paveEndpoint()): Promise<StopResult> {
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: functionHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ action: "unsubscribe_reminders", token }),
    });
    const body = (await res.json().catch(() => ({}))) as { message?: unknown; error?: unknown };
    if (res.ok) return { ok: true, message: UNSUBSCRIBED_TEXT };
    return { ok: false, message: typeof body.error === "string" && body.error.trim() ? body.error : FAILED_TEXT };
  } catch {
    return { ok: false, message: FAILED_TEXT };
  }
}
