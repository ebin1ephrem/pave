// Creates or updates the visitor as a Brevo contact. Used only when BREVO_API_KEY is set.
// Never throws; errors come back with email addresses masked.

import { redactEmails } from "../_shared/redact.ts";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export interface CrmResult {
  id: string | null;
  detail: string;
}

const BASE = "https://api.brevo.com/v3/contacts";

/** "Asha Rao Menon" -> FIRSTNAME "Asha", LASTNAME "Rao Menon". Both are standard Brevo attributes. */
export function nameAttributes(fullName: string | null): Record<string, string> {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return {};
  return parts.length === 1 ? { FIRSTNAME: parts[0]! } : { FIRSTNAME: parts[0]!, LASTNAME: parts.slice(1).join(" ") };
}

export async function upsertContact(email: string, fullName: string | null, apiKey: string, fetchFn: Fetch = fetch): Promise<CrmResult> {
  const headers = { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" };
  try {
    const res = await fetchFn(BASE, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, updateEnabled: true, attributes: nameAttributes(fullName) }),
    });
    if (res.status === 201) {
      const data = (await res.json().catch(() => ({}))) as { id?: number | string };
      return data.id != null ? { id: String(data.id), detail: "Contact created" } : { id: null, detail: "Contact created; no id returned" };
    }
    if (res.status === 204) {
      // Updated an existing contact: Brevo returns no body, so look the id up.
      const got = await fetchFn(`${BASE}/${encodeURIComponent(email)}?identifierType=email_id`, { method: "GET", headers });
      const data = (await got.json().catch(() => ({}))) as { id?: number | string };
      return { id: got.ok && data.id != null ? String(data.id) : null, detail: "Contact updated" };
    }
    return { id: null, detail: `CRM answered ${res.status}: ${redactEmails((await res.text().catch(() => "")).slice(0, 200))}` };
  } catch (e) {
    return { id: null, detail: `CRM could not be reached: ${redactEmails(e instanceof Error ? e.message : String(e))}` };
  }
}
