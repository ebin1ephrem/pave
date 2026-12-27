// Public enquiries from the website (demo, sample, footer, contact, privacy_request). No sign-in: deploy with
// --no-verify-jwt. The pipeline itself is in logic.ts; this file connects it to the database,
// the rate limiter, email and the CRM.
//
// Settings (function secrets): ALLOWED_ORIGINS, RATE_LIMIT_SALT, TURNSTILE_SECRET_KEY,
// LEAD_DAILY_EMAIL_CAP (optional, default 100), NOTIFY_TO (staff address), PRIVACY_NOTIFY_TO
// (optional: where privacy requests go; falls back to NOTIFY_TO), EMAIL_FROM (sender, an
// @getpave.si address), RESEND_API_KEY (sends the emails), EMAIL_PROVIDER (optional: "brevo"
// switches sending back to Brevo), BREVO_API_KEY (the CRM contact sync, and sending only when
// EMAIL_PROVIDER is "brevo"). NOTIFY_TO and EMAIL_FROM are separate settings; neither falls
// back to the other. Without TURNSTILE_SECRET_KEY every request is refused (fail closed).
// Privacy requests are never added to the CRM, never send the requester an email, and are not held
// back by the daily email cap.
// The optional phone number (demo and contact only) is stored and shown in the staff notification
// only: it is never sent to the CRM and never put in the visitor's confirmation.
// Logs never contain secrets, Turnstile tokens or full visitor addresses.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders, isAllowedOrigin, parseOrigins } from "../_shared/cors.ts";
import { type MailSettings, sendMail } from "../_shared/mailer.ts";
import { clientIp, hashIp, rpcHit, saltedHash } from "../_shared/ratelimit.ts";
import { maskEmail, redactEmails } from "../_shared/redact.ts";
import { upsertContact } from "./crm.ts";
import { turnstileVerifier } from "../_shared/turnstile.ts";
import {
  addsToCrm,
  dailyEmailCap,
  emailsFor,
  type LeadRow,
  processLead,
  REFUSED,
  REFUSED_STATUS,
  reserveEmails,
  staffAddress,
  staffNotification,
  visitorConfirmation,
} from "./logic.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const ALLOWED_ORIGINS = parseOrigins(Deno.env.get("ALLOWED_ORIGINS"));
const SALT = Deno.env.get("RATE_LIMIT_SALT") ?? "";
const NOTIFY_TO = Deno.env.get("NOTIFY_TO")?.trim() || null;
const PRIVACY_NOTIFY_TO = Deno.env.get("PRIVACY_NOTIFY_TO")?.trim() || null;
const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY")?.trim() || null;
const MAIL: MailSettings = {
  EMAIL_PROVIDER: Deno.env.get("EMAIL_PROVIDER"),
  BREVO_API_KEY: BREVO_API_KEY ?? undefined,
  RESEND_API_KEY: Deno.env.get("RESEND_API_KEY"),
  EMAIL_FROM: Deno.env.get("EMAIL_FROM"),
};
const verifyToken = turnstileVerifier(Deno.env.get("TURNSTILE_SECRET_KEY"));
const DAILY_EMAIL_CAP = dailyEmailCap(Deno.env.get("LEAD_DAILY_EMAIL_CAP"));
const MAX_BODY_BYTES = 20_000;

const json = (cors: Record<string, string>, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const log = (msg: string) => console.log(redactEmails(msg));

/**
 * Staff notification, visitor confirmation and CRM contact. Failures are logged, never shown to the
 * visitor. When the daily email cap was reached (sendEmails false) only the CRM contact is made.
 */
async function followUp(id: string, row: LeadRow, sendEmails: boolean) {
  const who = maskEmail(row.work_email);
  const tasks: Promise<void>[] = [];
  const staff = staffAddress(row.kind, NOTIFY_TO, PRIVACY_NOTIFY_TO);

  if (!sendEmails) {
    log(`lead ${id}: daily email cap (${DAILY_EMAIL_CAP}) reached; stored as queued_no_email, no email sent`);
  } else if (staff) {
    tasks.push(
      sendMail({ to: staff, replyTo: row.work_email, ...staffNotification(row), idempotencyKey: `lead-${id}-staff` }, MAIL).then((r) =>
        log(`lead ${id}: staff notification ${r.status} (${r.detail})`),
      ),
    );
  } else {
    log(
      row.kind === "privacy_request"
        ? `lead ${id}: configuration error: neither PRIVACY_NOTIFY_TO nor NOTIFY_TO is set, so this privacy request was stored but nobody was told`
        : `lead ${id}: NOTIFY_TO is not set, so no staff notification was sent`,
    );
  }

  const confirmation = sendEmails ? visitorConfirmation(row) : null;
  if (confirmation) {
    tasks.push(
      sendMail({ to: row.work_email, ...confirmation, idempotencyKey: `lead-${id}-confirmation` }, MAIL).then((r) => log(`lead ${id}: confirmation to ${who} ${r.status} (${r.detail})`)),
    );
  }

  if (BREVO_API_KEY && addsToCrm(row.kind)) {
    tasks.push(
      upsertContact(row.work_email, row.full_name, BREVO_API_KEY).then(async (c) => {
        log(`lead ${id}: CRM ${c.detail}`);
        if (c.id) {
          const { error } = await admin.from("leads").update({ crm_contact_id: c.id }).eq("id", id);
          if (error) log(`lead ${id}: could not store the CRM id: ${error.message}`);
        }
      }),
    );
  }

  const settled = await Promise.allSettled(tasks);
  for (const s of settled) if (s.status === "rejected") log(`lead ${id}: follow-up failed: ${String(s.reason)}`);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, ALLOWED_ORIGINS);
  if (origin !== null && !isAllowedOrigin(origin, ALLOWED_ORIGINS)) return json(cors, REFUSED, REFUSED_STATUS);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(cors, { error: "Use POST." }, 405);

  try {
    if (!SALT) {
      log("lead: configuration error: RATE_LIMIT_SALT is not set; refusing requests");
      return json(cors, REFUSED, REFUSED_STATUS);
    }
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json(cors, { error: "The request is too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(cors, { error: "Send the form as JSON." }, 400);
    }

    const ip = clientIp(req.headers);
    const ipHash = await hashIp(ip, SALT);
    const hit = rpcHit(admin);
    const result = await processLead(body, ipHash, {
      verify: (token) => verifyToken(token, ip),
      hit,
      hashEmail: (email) => saltedHash(email, SALT),
      hasRecent: async (email, kind, since, requestType) => {
        let query = admin
          .from("leads")
          .select("id")
          .eq("work_email", email)
          .eq("kind", kind)
          .gte("created_at", since.toISOString());
        // Privacy requests: only the same request type counts as a duplicate.
        if (requestType) query = query.eq("request_type", requestType);
        const { data, error } = await query.limit(1);
        if (error) throw new Error(`duplicate check failed: ${error.message}`);
        return (data ?? []).length > 0;
      },
      insert: async (row) => {
        const { data, error } = await admin.from("leads").insert(row).select("id").single();
        if (error) throw new Error(`insert failed: ${error.message}`);
        return data.id as string;
      },
      reserveEmails: async (row) => {
        try {
          return await reserveEmails(emailsFor(row, NOTIFY_TO !== null), DAILY_EMAIL_CAP, hit);
        } catch (e) {
          // If the counter cannot be read, no email goes out; the lead is still stored.
          log(`lead: daily email cap check failed: ${e instanceof Error ? e.message : String(e)}`);
          return false;
        }
      },
    });

    // The outcome is logged without the address; the visitor only ever sees the generic answer.
    if (result.refusal === "not_configured") {
      log("lead: configuration error: TURNSTILE_SECRET_KEY is not set or was rejected by Cloudflare; refusing requests");
    }
    log(
      `lead: ${result.outcome}` +
        (result.refusal ? ` (${result.refusal})` : "") +
        (result.stored ? ` ${result.stored.id} (${result.stored.row.kind}, ${maskEmail(result.stored.row.work_email)})` : ""),
    );
    if (result.stored) await followUp(result.stored.id, result.stored.row, result.stored.sendEmails);
    return json(cors, result.body, result.status);
  } catch (e) {
    log(`lead: error: ${e instanceof Error ? e.message : String(e)}`);
    return json(cors, { error: "Something went wrong. Please try again." }, 500);
  }
});
