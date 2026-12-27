// PAVE server actions that need more than a signed-in user's own rights:
// inviting people (creates accounts) and sending email. Every action checks the caller's
// rights with the same database functions the access rules use.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { render } from "./emails/templates.ts";
import { corsHeaders, isAllowedOrigin, parseOrigins } from "../_shared/cors.ts";
import { checkEmail, isReservedAddress, RESERVED_DETAIL } from "../_shared/email-check.ts";
import { MAX_FOUNDERS_PER_CALL, planFounders, readFounderBatch, REPLACED_DETAIL } from "../_shared/founder-invites.ts";
import { FOUNDER_LIMIT_MESSAGE, founderLimitError, isSharedMailbox, SHARED_MAILBOX_WARNING } from "../_shared/founders.ts";
import { ONE_CLICK_ACTION, oneClickUrl, ownHeadersFor } from "../_shared/mail-headers.ts";
import { type MailSettings, NO_PROVIDER, providerOf, sendMail } from "../_shared/mailer.ts";
import { redactEmails } from "../_shared/redact.ts";
import { actionChecks, type Check, clientIp, hashIp, oneClickChecks, publicChecks, unsubscribeChecks, withinLimits } from "../_shared/ratelimit.ts";
import { safeEqual } from "../_shared/secret.ts";
import { siteFromEnv } from "../_shared/site.ts";
import { makeUnsubscribeToken, unsubscribeLink } from "../_shared/unsubscribe-token.ts";
import { prepareFounderInvite } from "./invite-steps.ts";
import { Refused } from "./refused.ts";
import { oneClickUnsubscribe, pageFor, unsubscribeReminders } from "./unsubscribe.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Email: Resend by default; EMAIL_PROVIDER=brevo switches back to Brevo (see _shared/mailer.ts).
const MAIL: MailSettings = {
  EMAIL_PROVIDER: Deno.env.get("EMAIL_PROVIDER"),
  BREVO_API_KEY: Deno.env.get("BREVO_API_KEY"),
  RESEND_API_KEY: Deno.env.get("RESEND_API_KEY"),
  EMAIL_FROM: Deno.env.get("EMAIL_FROM"),
};
// Shared with the daily job through Supabase Vault. When it is unset, dispatch is refused.
const DISPATCH_SECRET = Deno.env.get("DISPATCH_SECRET");
// Signs the "Stop these reminders" link in reminder emails. When it is unset, reminders still go
// out, without that link, and the unsubscribe action refuses every link.
const UNSUBSCRIBE_SECRET = Deno.env.get("UNSUBSCRIBE_SECRET");

// Browsers may call this function only from these sites (comma-separated, exact origins).
const ALLOWED_ORIGINS = parseOrigins(Deno.env.get("ALLOWED_ORIGINS"));

const json = (cors: Record<string, string>, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

/** The caller's IP, hashed with RATE_LIMIT_SALT. Without the salt every call is refused. */
async function ipHashOf(req: Request): Promise<string> {
  try {
    return await hashIp(clientIp(req.headers), Deno.env.get("RATE_LIMIT_SALT") ?? "");
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    throw new Refused("PAVE's server setup is incomplete.", 503);
  }
}

/** Counts the call against each bucket; refuses with 429 when one is over its limit. Fails closed if the count fails. */
async function enforce(checks: Check[]) {
  const ok = await withinLimits(checks, async (bucket, limit, windowSeconds) => {
    const { data, error } = await admin.rpc("rate_limit_hit", { _bucket: bucket, _limit: limit, _window_seconds: windowSeconds });
    if (error) {
      console.error("rate_limit_hit failed:", error.message);
      throw new Refused("Please try again shortly.", 503);
    }
    return data === true;
  });
  if (!ok) throw new Refused("Too many requests. Try again later.", 429);
}

/** The site that email links point to: env SITE_URL. Anything the request says (body.origin) is ignored. */
function siteOf(): string {
  try {
    return siteFromEnv(Deno.env.get("SITE_URL"));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    throw new Refused("PAVE's email setup is incomplete.", 500);
  }
}

/** This function's own address, for the one-click link in reminder headers. */
const FUNCTION_URL = `${URL_}/functions/v1/pave`;

/**
 * The signed token for a reminder's "Stop these reminders" links, made now and never stored. Null
 * (and a log line with no address in it) when the secret is not set or the person cannot be found:
 * the reminder is then sent without the line and with the mailto header. Never throws.
 */
async function stopTokenFor(email: string): Promise<string | null> {
  try {
    if (!UNSUBSCRIBE_SECRET?.trim()) {
      console.warn("UNSUBSCRIBE_SECRET is not set: reminder sent without its Stop these reminders link.");
      return null;
    }
    const id = await findUser(email);
    if (!id) {
      console.warn("Reminder sent without its Stop these reminders link: no account for [address].");
      return null;
    }
    return await makeUnsubscribeToken(id, UNSUBSCRIBE_SECRET);
  } catch (e) {
    console.warn("Reminder sent without its Stop these reminders link:", redactEmails(e instanceof Error ? e.message : String(e)));
    return null;
  }
}

/** What one delivery left in the outbox row: the status and detail as stored. */
type Delivered = { to_email: string; status: string; detail: string | null };

/**
 * Sends one queued email through the shared adapter. Without an email provider only invitations
 * go out, through Supabase's own mail. Returns what it stored for the row, so the caller does not
 * have to read it back: if storing the result failed, the row is still as it was inserted
 * (queued, no detail), and that is what is returned.
 */
async function deliver(row: { id: string; to_email: string; template: string; payload: Record<string, string> }): Promise<Delivered> {
  const done = async (status: string, detail: string): Promise<Delivered> => {
    const { error } = await admin
      .from("email_outbox")
      .update({ status, detail, sent_at: status === "sent" ? new Date().toISOString() : null })
      .eq("id", row.id);
    return error ? { to_email: row.to_email, status: "queued", detail: null } : { to_email: row.to_email, status, detail };
  };
  try {
    const site = row.payload.site;
    // Reserved domains (RFC 2606) can never receive mail. Sample and test accounts use them.
    if (isReservedAddress(row.to_email)) return await done("skipped", RESERVED_DETAIL);
    if (providerOf(MAIL) && MAIL.EMAIL_FROM) {
      const payload = { ...row.payload };
      if (row.template === "invitation") {
        const { data, error } = await admin.auth.admin.generateLink({
          type: "magiclink",
          email: row.to_email,
          options: { redirectTo: `${site}/sign-in` },
        });
        if (error) throw error;
        payload.link = data.properties.action_link;
      }
      // Reminders: the page link in the text (token after #) and the one-click link in the header
      // (token as a query value). Every other email is a service email: no List-Unsubscribe header
      // through Resend (ownHeadersFor; the Brevo fallback adds its mailto one).
      let oneClick: string | null = null;
      if (row.template === "reminder") {
        const token = await stopTokenFor(row.to_email);
        if (token && site) payload.unsubscribe = unsubscribeLink(site, token);
        if (token) oneClick = oneClickUrl(FUNCTION_URL, token);
      }
      const mail = render(row.template, payload);
      if (!mail) return await done("failed", `Unknown template ${row.template}`);
      // The outbox row id makes the idempotency key: a retry of this row is delivered at most once.
      const sent = await sendMail(
        { to: row.to_email, subject: mail.subject, text: mail.text, links: mail.links, headers: ownHeadersFor(row.template, oneClick), idempotencyKey: `outbox-${row.id}` },
        MAIL,
      );
      return await done(sent.status, sent.detail);
    }
    if (row.template === "invitation") {
      const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
      const { error } = await anon.auth.signInWithOtp({
        email: row.to_email,
        options: { shouldCreateUser: false, emailRedirectTo: `${site}/sign-in` },
      });
      if (error) return await done("failed", redactEmails(error.message));
      return await done("sent", "Sent as a standard Supabase sign-in email (no email provider is configured)");
    }
    return await done("skipped", NO_PROVIDER);
  } catch (e) {
    return await done("failed", redactEmails(e instanceof Error ? e.message : String(e)));
  }
}

async function dispatch(limit = 50) {
  const { data } = await admin.from("email_outbox").select("id, to_email, template, payload").eq("status", "queued").order("created_at").limit(limit);
  // Reminders are queued by the database (queue_due_reminders), which does not know the site
  // address, so their links are completed here. Rows queued by this function already carry it.
  const rows = data ?? [];
  const site = rows.some((r) => !r.payload?.site) ? siteOf() : null;
  for (const row of rows) await deliver(row.payload?.site || !site ? row : { ...row, payload: { ...row.payload, site } });
  return rows.length;
}

async function queue(rows: { tenant_id: string | null; to_email: string; template: string; payload: Record<string, unknown> }[]) {
  if (rows.length === 0) return [];
  const { data, error } = await admin.from("email_outbox").insert(rows).select("id, to_email, template, payload");
  if (error) throw error;
  // Each delivery returns what it stored, so the rows are not read back afterwards.
  const out: Delivered[] = [];
  for (const row of data) out.push(await deliver(row));
  return out;
}

/**
 * The accounts for these email addresses, keyed by lower-case email. Found by the sign-in (auth)
 * email through auth_user_ids, never by profiles.email: a profile email is not proof of an account.
 */
async function usersByEmail(emails: string[]): Promise<Map<string, string>> {
  if (emails.length === 0) return new Map();
  const { data, error } = await admin.rpc("auth_user_ids", { _emails: emails });
  if (error) throw error;
  return new Map(((data ?? []) as { email: string; user_id: string }[]).map((r) => [r.email.toLowerCase(), r.user_id]));
}

/** The account for an email, by its sign-in email, or null. */
async function findUser(email: string): Promise<string | null> {
  return (await usersByEmail([email])).get(email.toLowerCase()) ?? null;
}

/** Finds the account for an email, or creates one. Accounts exist only by invitation. */
async function ensureUser(email: string, fullName: string | null): Promise<string> {
  return (await findUser(email)) ?? (await createUser(email, fullName));
}

async function createUser(email: string, fullName: string | null): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName ?? "" },
  });
  if (error || !data.user) throw new Refused(error?.message ?? "The account could not be created.");
  return data.user.id;
}

async function founderRecipients(filter: { program_id?: string; enrollment_id?: string }) {
  let q = admin
    .from("enrollments")
    .select("id, tenant_id, programs(name), startups(name, startup_members(profiles(email, full_name)))")
    .eq("status", "active");
  if (filter.program_id) q = q.eq("program_id", filter.program_id);
  if (filter.enrollment_id) q = q.eq("id", filter.enrollment_id);
  const { data, error } = await q;
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  return (data as any[]).flatMap((e) =>
    (e.startups?.startup_members ?? [])
      // deno-lint-ignore no-explicit-any
      .map((m: any) => ({ email: m.profiles?.email as string | undefined, name: (m.profiles?.full_name as string | null) ?? null }))
      .filter((m: { email?: string }) => Boolean(m.email))
      .map((m: { email: string; name: string | null }) => ({
        email: m.email, name: m.name, tenant_id: e.tenant_id, startup: e.startups.name, program: e.programs.name, enrollment_id: e.id,
      })),
  );
}

async function handle(body: Record<string, unknown>, caller: SupabaseClient, callerName: string, callerId: string) {
  const can = async (fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await caller.rpc(fn, args);
    if (error) throw new Refused("Your rights could not be checked.", 403);
    return data === true;
  };
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const emailOf = () => {
    const checked = checkEmail(body.email);
    if (!checked.ok) throw new Refused(checked.error);
    return checked.email;
  };
  const invite = (tenant_id: string, email: string, role: string, context: string, site: string) =>
    queue([{ tenant_id, to_email: email, template: "invitation", payload: { name: text("full_name"), role, context, inviter: callerName, site } }]);

  // Records an invitation in the audit log against the invited person's user id, never the address.
  // A failure to record is logged (without addresses) but does not undo the invitation.
  type Sent = { to_email: string; status: string; detail: string | null };
  const recordInvites = async (role: "founder" | "manager" | "customer_admin", tenant: string, sent: { user: string; status: string }[]) => {
    for (const x of sent) {
      const status = ["sent", "held", "skipped", "failed", "queued"].includes(x.status) ? x.status : "failed";
      const { error } = await admin.rpc("record_audit_event", {
        _actor: callerId, _action: `invite_${role}_${status}`, _table: "profiles", _row: x.user, _tenant: tenant,
      });
      if (error) console.error("record_audit_event failed:", redactEmails(error.message));
    }
  };
  const statusOf = (emails: Sent[], email: string) => emails.find((e) => e.to_email === email)?.status ?? "failed";

  const startupOf = async (id: string) => {
    const { data } = await admin.from("startups").select("name, tenant_id").eq("id", id).maybeSingle();
    if (!data) throw new Refused("That startup does not exist.");
    return data as { name: string; tenant_id: string };
  };
  // Sends a founder their invitation. A direct invitation (or Resend) replaces one still held from
  // an import, so "Send invites" cannot send it twice. Reserved test addresses are skipped in deliver().
  const inviteFounder = async (s: { name: string; tenant_id: string }, email: string, user: string, site: string) => {
    await admin.from("email_outbox").update({ status: "skipped", detail: REPLACED_DETAIL })
      .eq("status", "held").eq("template", "invitation").eq("tenant_id", s.tenant_id).eq("to_email", email);
    const emails = await invite(s.tenant_id, email, "founder", s.name, site);
    await recordInvites("founder", s.tenant_id, [{ user, status: statusOf(emails, email) }]);
    return emails;
  };

  switch (body.action) {
    case "invite_customer_admin": {
      if (!(await can("is_merstra_admin"))) throw new Refused("Only Merstra can add a customer administrator.", 403);
      const site = siteOf(), email = emailOf(), tenant = text("tenant_id");
      const { data: t } = await admin.from("tenants").select("name").eq("id", tenant).maybeSingle();
      if (!t) throw new Refused("That organisation does not exist.");
      const user = await ensureUser(email, text("full_name") || null);
      await admin.from("tenant_members").upsert({ tenant_id: tenant, user_id: user, role: "customer_admin" });
      const emails = await invite(tenant, email, "customer_admin", t.name, site);
      await recordInvites("customer_admin", tenant, [{ user, status: statusOf(emails, email) }]);
      return { emails };
    }
    case "invite_manager": {
      const tenant = text("tenant_id"), program = text("program_id");
      if (!((await can("is_merstra_admin")) || (await can("is_tenant_admin", { _tenant: tenant })))) {
        throw new Refused("Only an administrator of this organisation can add managers.", 403);
      }
      const site = siteOf(), email = emailOf();
      const { data: t } = await admin.from("tenants").select("name").eq("id", tenant).maybeSingle();
      if (!t) throw new Refused("That organisation does not exist.");
      let context = t.name;
      if (program) {
        const { data: p } = await admin.from("programs").select("name, tenant_id").eq("id", program).maybeSingle();
        if (!p || p.tenant_id !== tenant) throw new Refused("That program does not belong to this organisation.");
        context = p.name;
      }
      const user = await ensureUser(email, text("full_name") || null);
      const { data: existing } = await admin.from("tenant_members").select("role").eq("tenant_id", tenant).eq("user_id", user).maybeSingle();
      if (!existing) await admin.from("tenant_members").insert({ tenant_id: tenant, user_id: user, role: "manager" });
      if (program) await admin.from("program_managers").upsert({ program_id: program, user_id: user });
      const emails = await invite(tenant, email, "manager", context, site);
      await recordInvites("manager", tenant, [{ user, status: statusOf(emails, email) }]);
      return { emails };
    }
    case "invite_founder": {
      const startup = text("startup_id");
      // The permission checks, the startup read and the account lookup run together; refusals
      // come in the same order, with the same messages, as before (invite-steps.ts).
      const { site, email, startup: s, user } = await prepareFounderInvite(
        { startupId: startup, email: body.email, fullName: text("full_name") || null },
        { can, site: siteOf, checkEmail, startup: startupOf, findUser, createUser },
      );
      const linked = await admin.from("startup_members").upsert({ startup_id: startup, user_id: user });
      if (linked.error) throw linked.error.code === "23514" ? new Refused(FOUNDER_LIMIT_MESSAGE) : linked.error;
      return { emails: await inviteFounder(s, email, user, site) };
    }
    case "add_cofounder": {
      // A founder (or the program's manager, or Merstra) adds another founder to the startup.
      // Every founder gets their own account and invitation.
      const startup = text("startup_id");
      if (!UUID_RE.test(startup)) throw new Refused("That startup does not exist.");
      if (!((await can("is_merstra_admin")) || (await can("is_startup_member", { _startup: startup })) || (await can("manages_startup", { _startup: startup })))) {
        throw new Refused("You cannot add founders to this startup.", 403);
      }
      const site = siteOf(), email = emailOf();
      if (!text("full_name")) throw new Refused("Enter the co-founder's name.");
      if (isSharedMailbox(email) && body.confirm_shared !== true) throw new Refused(SHARED_MAILBOX_WARNING, 409);
      const s = await startupOf(startup);
      // Check the cap before creating an account; the database checks it again when adding.
      const { data: members, error: membersError } = await admin.from("startup_members").select("user_id").eq("startup_id", startup);
      if (membersError) throw membersError;
      // Already a founder: matched by the account of that sign-in email, not by a profile email.
      const existing = await findUser(email);
      if (existing && (members ?? []).some((m) => m.user_id === existing)) throw new Refused("This person is already a founder of this startup.");
      const full = founderLimitError((members ?? []).length);
      if (full) throw new Refused(full);
      const user = existing ?? (await createUser(email, text("full_name")));
      // Only this function may call add_cofounder (service role). The database checks the caller's
      // rights again, by their id, and records them as the actor.
      const { error } = await admin.rpc("add_cofounder", { _startup: startup, _user: user, _actor: callerId });
      if (error) {
        if (error.code === "23514") throw new Refused(FOUNDER_LIMIT_MESSAGE);
        if (error.code === "42501") throw new Refused("You cannot add founders to this startup.", 403);
        throw new Refused("The co-founder could not be added. Try again.", 500);
      }
      return { emails: await inviteFounder(s, email, user, site) };
    }
    case "link_founders": {
      // After import_startups: link each founder to their new startup and hold or send their invitation.
      const program = text("program_id");
      if (!((await can("is_merstra_admin")) || (await can("manages_program", { _program: program })))) {
        throw new Refused("You do not manage this program.", 403);
      }
      const batch = readFounderBatch(body.founders);
      if ("error" in batch) throw new Refused(batch.error);
      const hold = body.hold !== false; // Held unless the caller says otherwise.
      const site = siteOf();
      const { data: p } = await admin.from("programs").select("tenant_id").eq("id", program).maybeSingle();
      if (!p) throw new Refused("That program does not exist.");
      const plans = planFounders(batch.founders, hold);
      const ids = [...new Set(plans.filter((x) => !("refused" in x)).map((x) => x.startup_id))];
      const { data: enrolled, error: enrolledError } = ids.length
        ? await admin.from("enrollments").select("startup_id, startups(name)").eq("program_id", program).in("startup_id", ids)
        : { data: [], error: null };
      if (enrolledError) throw enrolledError;
      // deno-lint-ignore no-explicit-any
      const names = new Map((enrolled ?? []).map((e: any) => [e.startup_id as string, e.startups?.name as string]));
      type Out = { line: number; startup_id: string; email: string | null; status: string; detail: string | null };
      const out: Out[] = [];
      const send: { id: string; to_email: string; template: string; payload: Record<string, string> }[] = [];
      const userOf = new Map<number, string>(); // file line -> invited user id, for the audit log
      for (const plan of plans) {
        if ("refused" in plan) {
          out.push({ line: plan.line, startup_id: plan.startup_id, email: null, status: "failed", detail: plan.refused });
          continue;
        }
        const row = { line: plan.line, startup_id: plan.startup_id, email: plan.email };
        const startupName = names.get(plan.startup_id);
        if (!startupName) {
          out.push({ ...row, status: "failed", detail: "This startup is not in the program." });
          continue;
        }
        try {
          const user = await ensureUser(plan.email, plan.full_name || null);
          userOf.set(plan.line, user);
          const linked = await admin.from("startup_members").upsert({ startup_id: plan.startup_id, user_id: user });
          if (linked.error) throw linked.error.code === "23514" ? new Refused(FOUNDER_LIMIT_MESSAGE) : linked.error;
          const { data: queued, error } = await admin.from("email_outbox").insert({
            tenant_id: p.tenant_id, to_email: plan.email, template: "invitation", status: plan.initial, detail: plan.detail,
            payload: { name: plan.full_name, role: "founder", context: startupName, inviter: callerName, site, program_id: program },
          }).select("id, to_email, template, payload").single();
          if (error) throw error;
          out.push({ ...row, status: plan.initial, detail: plan.detail });
          if (plan.initial === "queued") send.push(queued);
        } catch (e) {
          console.error("link_founders:", redactEmails(e instanceof Error ? e.message : String(e)));
          out.push({ ...row, status: "failed", detail: e instanceof Refused ? e.message : "This founder could not be linked. Try Resend." });
        }
      }
      // With Hold invites off, send now and report how each one went.
      for (const row of send) await deliver(row);
      if (send.length) {
        const { data: after } = await admin.from("email_outbox").select("to_email, status, detail").in("id", send.map((r) => r.id));
        for (const a of after ?? []) {
          const o = out.find((x) => x.email === a.to_email && x.status === "queued");
          if (o) Object.assign(o, { status: a.status, detail: a.detail });
        }
      }
      await recordInvites("founder", p.tenant_id, out.flatMap((o) => (userOf.has(o.line) && o.status !== "failed" ? [{ user: userOf.get(o.line)!, status: o.status }] : [])));
      return { founders: out };
    }
    case "release_invites": {
      // "Send invites": sends the program's held invitations, up to MAX_FOUNDERS_PER_CALL per call.
      const program = text("program_id");
      if (!((await can("is_merstra_admin")) || (await can("manages_program", { _program: program })))) {
        throw new Refused("You do not manage this program.", 403);
      }
      const site = siteOf();
      const heldFor = () => admin.from("email_outbox").select("id", { count: "exact", head: true })
        .eq("status", "held").eq("template", "invitation").eq("payload->>program_id", program);
      const { data: held, error } = await admin.from("email_outbox").select("id")
        .eq("status", "held").eq("template", "invitation").eq("payload->>program_id", program)
        .order("created_at").limit(MAX_FOUNDERS_PER_CALL);
      if (error) throw error;
      const ids = (held ?? []).map((r) => r.id);
      // Claim the rows first (held -> queued), so two presses cannot send the same invitation twice.
      const { data: claimed, error: claimError } = ids.length
        ? await admin.from("email_outbox").update({ status: "queued", detail: null }).in("id", ids).eq("status", "held")
          .select("id, tenant_id, to_email, template, payload")
        : { data: [], error: null };
      if (claimError) throw claimError;
      for (const row of claimed ?? []) await deliver({ ...row, payload: { ...row.payload, site } });
      const { data: after } = ids.length
        ? await admin.from("email_outbox").select("to_email, status, detail").in("id", ids)
        : { data: [] };
      // The accounts by their sign-in email, never by profiles.email.
      const idOf = await usersByEmail((claimed ?? []).map((r) => r.to_email));
      for (const r of claimed ?? []) {
        const user = idOf.get(String(r.to_email).toLowerCase());
        if (user) await recordInvites("founder", r.tenant_id, [{ user, status: statusOf(after ?? [], r.to_email) }]);
      }
      const { count } = await heldFor();
      return { emails: after ?? [], remaining: count ?? 0 };
    }
    case "notify_checkpoint_opened": {
      const program = text("program_id"), type = text("type");
      if (!(await can("manages_program", { _program: program }))) throw new Refused("You do not manage this program.", 403);
      const site = siteOf();
      const { data: w } = await admin.from("checkpoint_windows").select("is_open, due_date").eq("program_id", program).eq("type", type).maybeSingle();
      if (!w?.is_open) throw new Refused("That checkpoint is not open.");
      const people = await founderRecipients({ program_id: program });
      const label = await labelFor(program, type);
      return {
        emails: await queue(people.map((p) => ({
          tenant_id: p.tenant_id, to_email: p.email, template: "checkpoint_opened",
          payload: { name: p.name, startup: p.startup, program: p.program, checkpoint: type, label, due_date: w.due_date, site },
        }))),
      };
    }
    case "notify_checkpoint_reopened":
    case "request_evidence": {
      const checkpoint = text("checkpoint_id");
      const { data: c } = await admin.from("checkpoints").select("type, enrollment_id, enrollments(program_id)").eq("id", checkpoint).maybeSingle();
      if (!c || !(await can("manages_enrollment", { _enrollment: c.enrollment_id }))) throw new Refused("You do not manage this startup.", 403);
      const site = siteOf();
      const people = await founderRecipients({ enrollment_id: c.enrollment_id });
      const template = body.action === "request_evidence" ? "evidence_requested" : "checkpoint_reopened";
      const label = await labelFor((c.enrollments as unknown as { program_id: string } | null)?.program_id ?? "", c.type);
      return {
        emails: await queue(people.map((p) => ({
          tenant_id: p.tenant_id, to_email: p.email, template,
          payload: { name: p.name, startup: p.startup, program: p.program, checkpoint: c.type, label, note: text("note").slice(0, 1000), dimension: text("dimension"), site },
        }))),
      };
    }
    default:
      throw new Refused("Unknown action.");
  }
}

/** "Evaluation" for the single checkpoint of a Benchmark-only program; otherwise the template's own name. */
async function labelFor(programId: string, type: string): Promise<string | null> {
  if (type !== "benchmark" || !programId) return null;
  const { data } = await admin.from("programs").select("checkpoint_setup").eq("id", programId).maybeSingle();
  return data?.checkpoint_setup === "evaluation" ? "Evaluation" : null;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, ALLOWED_ORIGINS);
  // A browser always sends Origin; server-to-server calls (the daily job) send none.
  // A request from a site that is not on the list is refused outright.
  if (origin !== null && !isAllowedOrigin(origin, ALLOWED_ORIGINS)) return json(cors, { error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  // The one-click link in a reminder's List-Unsubscribe header. The mail provider posts it with a
  // form body and no sign-in; the token is in the query. A GET goes on to the /unsubscribe page.
  const query = new URL(req.url).searchParams;
  if (query.get("action") === ONE_CLICK_ACTION) {
    try {
      await enforce(publicChecks(await ipHashOf(req)));
      let site: string | null = null;
      try {
        site = siteOf();
      } catch {
        site = null;
      }
      const r = await oneClickUnsubscribe(req.method, new URL(req.url), {
        secret: UNSUBSCRIBE_SECRET,
        unsubscribe: async (userId) => await admin.rpc("unsubscribe_reminders", { _user: userId }),
        page: pageFor(site),
        allow: (userId) => enforce(oneClickChecks(userId)),
      });
      return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", ...r.headers } });
    } catch (e) {
      const status = e instanceof Refused ? e.status : 500;
      if (!(e instanceof Refused)) console.error(redactEmails(e instanceof Error ? e.message : String(e)));
      return new Response(e instanceof Refused ? e.message : "Something went wrong. Try again.", {
        status,
        headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }

  if (req.method !== "POST") return json(cors, { error: "Use POST." }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    // Every call is counted per IP hash before anything else runs, including the secret and sign-in checks.
    const ipHash = await ipHashOf(req);
    await enforce(publicChecks(ipHash));

    // The "Stop these reminders" link: no sign-in, the signed token is the proof. Counted per IP
    // on top of the public limit; the answer never says whether the account exists.
    if (body.action === "unsubscribe_reminders") {
      await enforce(unsubscribeChecks(ipHash));
      const r = await unsubscribeReminders(body, {
        secret: UNSUBSCRIBE_SECRET,
        unsubscribe: async (userId) => await admin.rpc("unsubscribe_reminders", { _user: userId }),
      });
      return json(cors, r.body, r.status);
    }

    // The daily job calls this with no sign-in, so it must prove itself with the shared secret.
    // It can only send mail that is already queued.
    if (body.action === "dispatch") {
      if (!(await safeEqual(req.headers.get("x-dispatch-secret"), DISPATCH_SECRET))) return json(cors, { error: "Unauthorized." }, 401);
      return json(cors, { processed: await dispatch() });
    }

    const auth = req.headers.get("Authorization") ?? "";
    const caller = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: who } = await caller.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!who?.user) return json(cors, { error: "Sign in first." }, 401);
    // The caller's name is read while the action's limits are counted; a refusal still wins.
    // The limits themselves stay one after another: a second bucket is counted only if the first passed.
    const [, { data: me }] = await Promise.all([
      enforce(actionChecks(body.action, who.user.id, ipHash)),
      admin.from("profiles").select("full_name").eq("id", who.user.id).maybeSingle(),
    ]);
    return json(cors, await handle(body, caller, me?.full_name || who.user.email || "Your program", who.user.id));
  } catch (e) {
    if (e instanceof Refused) return json(cors, { error: e.message }, e.status);
    console.error(redactEmails(e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ""}` : String(e)));
    return json(cors, { error: "Something went wrong. Try again." }, 500);
  }
});
