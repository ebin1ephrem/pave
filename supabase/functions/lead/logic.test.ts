import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PHONE_INVALID } from "../_shared/demo-validation";
import { upsertContact } from "./crm";
import { saltedHash } from "../_shared/ratelimit";
import { turnstileVerifier } from "../_shared/turnstile";
import { PRIVACY_REQUEST_NOTICE_VERSION } from "../_shared/privacy-request";
import {
  addsToCrm,
  capExempt,
  duplicateKey,
  CONSENT_VERSION,
  DEFAULT_DAILY_EMAIL_CAP,
  dailyEmailCap,
  emailsFor,
  GENERIC_SUCCESS,
  LEAD_EMAILS_PER_DAY,
  LEAD_PER_EMAIL,
  LEAD_PER_IP,
  type LeadDeps,
  type LeadKind,
  type LeadRow,
  parseLead,
  processLead,
  REFUSED,
  reserveEmails,
  staffAddress,
  staffNotification,
  toRow,
  validateLead,
  visitorConfirmation,
} from "./logic";

const demo = {
  kind: "demo",
  fullName: "Sample Person",
  workEmail: "Person@Example.org",
  organisation: "Sample incubator",
  role: "Program manager",
  orgType: "Incubator",
  country: "India",
  phone: "",
  volume: "26–100",
  message: "",
  consent: true,
  website: "",
  language: "en-GB",
  utm: { utm_source: "newsletter", utm_campaign: "launch", other: "dropped" },
  turnstileToken: "valid-token",
};

/**
 * A stand-in for Cloudflare's siteverify endpoint. "valid-token" passes as a token from the demo
 * form (action "demo"); "valid-token-<action>" passes as one from that form; "expired-token" has
 * timed out; anything else is invalid. No request leaves the test.
 */
const cloudflare = () =>
  vi.fn(async (_url: string, init: RequestInit) => {
    const token = (init.body as URLSearchParams).get("response") ?? "";
    const action = token === "valid-token" ? "demo" : token.startsWith("valid-token-") ? token.slice("valid-token-".length) : null;
    const body =
      action !== null
        ? { success: true, "error-codes": [], action }
        : { success: false, "error-codes": [token === "expired-token" ? "timeout-or-duplicate" : "invalid-input-response"] };
    return new Response(JSON.stringify(body), { status: 200 });
  });

/**
 * An in-memory stand-in for the database: rate-limit windows that respect a fake clock, and a leads
 * table. `calls` records every step in order, so tests can see what ran before what.
 */
function memory(clock: { now: Date }, opts: { secret?: string | null; cap?: number } = {}) {
  const counts = new Map<string, number>();
  const rows: (LeadRow & { id: string })[] = [];
  const hitLog: string[] = [];
  const calls: string[] = [];
  const siteverify = cloudflare();
  const verifyToken = turnstileVerifier(opts.secret === undefined ? "test-secret" : opts.secret, siteverify);
  const hit: LeadDeps["hit"] = async (bucket, limit, windowSeconds) => {
    calls.push(`hit ${bucket.split(":").slice(0, 2).join(":")}`);
    hitLog.push(bucket);
    const key = `${bucket}@${Math.floor(clock.now.getTime() / 1000 / windowSeconds)}`;
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n <= limit;
  };
  const deps: LeadDeps = {
    verify: async (token) => {
      calls.push("verify");
      return verifyToken(token, "203.0.113.7");
    },
    hit,
    hashEmail: (email) => saltedHash(email, "test-salt"),
    hasRecent: async (email: string, kind: LeadKind, since: Date, requestType?: string) => {
      calls.push("duplicate check");
      return rows.some(
        (r) => r.work_email === email && r.kind === kind && new Date(r.consent_at) >= since && (requestType === undefined || r.request_type === requestType),
      );
    },
    insert: async (row) => {
      calls.push("insert");
      const id = `lead-${rows.length + 1}`;
      rows.push({ ...row, id });
      return id;
    },
    reserveEmails: (row) => reserveEmails(emailsFor(row, true), opts.cap ?? DEFAULT_DAILY_EMAIL_CAP, hit),
  };
  return { deps, rows, hitLog, calls, siteverify, counts };
}

const at = (iso: string) => ({ now: new Date(iso) });
/** A valid token from the form of this kind (its Turnstile action). */
const tokenFor = (kind: string) => `valid-token-${kind}`;
const run = (body: unknown, m: ReturnType<typeof memory>, clock: { now: Date }, ip = "ip-a") => processLead(body, ip, m.deps, clock.now);

describe("validation", () => {
  it("accepts a complete demo request", () => {
    expect(validateLead(parseLead(demo))).toEqual({});
  });
  it("uses validateDemoRequest for demo requests, with the site's wording", () => {
    const e = validateLead(parseLead({ ...demo, fullName: " ", orgType: "", consent: false }));
    expect(e).toEqual({
      fullName: "This field is required.",
      orgType: "Please choose an organisation type.",
      consent: "This field is required.",
    });
  });
  it("refuses values the form never offers and overlong fields", () => {
    expect(validateLead(parseLead({ ...demo, orgType: "Bank", volume: "lots" }))).toEqual({
      orgType: "Please choose an organisation type.",
      volume: "Please choose one of the options.",
    });
    expect(validateLead(parseLead({ ...demo, message: "x".repeat(5001) }))).toEqual({ message: "Please shorten this." });
  });
  it("only accepts consent sent as true, not a truthy string", () => {
    expect(validateLead(parseLead({ ...demo, consent: "yes" }))).toEqual({ consent: "This field is required." });
  });
  it("adds the server-side email checks: typos and disposable domains", () => {
    expect(validateLead(parseLead({ ...demo, workEmail: "person@gmial.com" })).workEmail).toMatch(/did you mean person@gmail\.com/);
    expect(validateLead(parseLead({ ...demo, workEmail: "person@mailinator.com" })).workEmail).toMatch(/disposable/);
    expect(validateLead(parseLead({ ...demo, workEmail: "not-an-email" })).workEmail).toBe("Please enter your work email.");
  });
  it("needs only email and consent for the shorter forms; contact and footer also need a message", () => {
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", message: "A question", consent: true }))).toEqual({});
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", consent: true }))).toEqual({ message: "This field is required." });
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", message: "   ", consent: true }))).toEqual({ message: "This field is required." });
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", message: "x".repeat(5000), consent: true }))).toEqual({});
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", message: "x".repeat(5001), consent: true }))).toEqual({ message: "Please shorten this." });
    expect(validateLead(parseLead({ kind: "sample", workEmail: "a@example.org", consent: true }))).toEqual({});
    expect(validateLead(parseLead({ kind: "sample", workEmail: "a@example.org", consent: false }))).toEqual({ consent: "This field is required." });
    expect(validateLead(parseLead({ kind: "contact", workEmail: "a@example.org", consent: true }))).toEqual({ message: "This field is required." });
  });
  it("keeps only known UTM keys and a well-formed language tag", () => {
    const p = parseLead({ ...demo, language: "<script>" });
    expect(p.utm).toEqual({ utm_source: "newsletter", utm_campaign: "launch" });
    expect(p.language).toBeNull();
    expect(parseLead(demo).language).toBe("en-GB");
  });
});

describe("processLead", () => {
  it("stores a valid request with consent recorded on the server", async () => {
    const clock = at("2026-12-13T10:00:00Z");
    const m = memory(clock);
    const r = await run(demo, m, clock);
    expect(r).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "stored" });
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({
      kind: "demo",
      work_email: "person@example.org",
      consent_version: CONSENT_VERSION,
      consent_at: "2026-12-13T10:00:00.000Z",
      ip_hash: "ip-a",
      utm: { utm_source: "newsletter", utm_campaign: "launch" },
    });
  });

  it("answers a filled honeypot with the same success and stores nothing", async () => {
    const clock = at("2026-12-13T10:00:00Z");
    const m = memory(clock);
    const r = await run({ ...demo, website: "http://spam.test" }, m, clock);
    expect(r).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "honeypot" });
    expect(m.rows).toHaveLength(0);
  });

  it("refuses a footer question with no question: the same 400 answer as other field errors, nothing stored", async () => {
    const clock = at("2026-12-13T10:00:00Z");
    const m = memory(clock);
    const r = await run({ kind: "footer", workEmail: "person@example.org", message: " ", consent: true, turnstileToken: tokenFor("footer") }, m, clock);
    expect(r).toEqual({ status: 400, body: { errors: { message: "This field is required." } }, outcome: "invalid" });
    expect(m.rows).toHaveLength(0);
    expect(m.calls).not.toContain("insert");
  });

  it("returns field errors with 400 and stores nothing", async () => {
    const clock = at("2026-12-13T10:00:00Z");
    const m = memory(clock);
    const r = await run({ ...demo, workEmail: "nope" }, m, clock);
    expect(r).toMatchObject({ status: 400, outcome: "invalid", body: { errors: { workEmail: "Please enter your work email." } } });
    expect((await run({ ...demo, kind: "newsletter" }, m, clock)).status).toBe(400);
    expect(m.rows).toHaveLength(0);
  });

  describe("rate limits", () => {
    it(`allows ${LEAD_PER_IP.limit} requests per IP hash per hour, then 429`, async () => {
      const clock = at("2026-12-13T10:00:00Z");
      const m = memory(clock);
      for (let i = 0; i < LEAD_PER_IP.limit; i++) {
        expect((await run({ ...demo, workEmail: `p${i}@example.org` }, m, clock)).status).toBe(200);
      }
      const over = await run({ ...demo, workEmail: "p9@example.org" }, m, clock);
      expect(over).toMatchObject({ status: 429, outcome: "ip_limited" });
      expect((await run({ ...demo, workEmail: "q@example.org" }, m, clock, "ip-b")).outcome).toBe("stored");
      clock.now = new Date("2026-12-13T11:00:00Z");
      expect((await run({ ...demo, workEmail: "p9@example.org" }, m, clock)).outcome).toBe("stored");
    });

    it("counts honeypot and invalid attempts against the IP too", async () => {
      const clock = at("2026-12-13T10:00:00Z");
      const m = memory(clock);
      for (let i = 0; i < LEAD_PER_IP.limit; i++) await run({ ...demo, website: "x" }, m, clock);
      expect((await run(demo, m, clock)).status).toBe(429);
    });

    it(`allows ${LEAD_PER_EMAIL.limit} requests per email per day, then a silent generic success`, async () => {
      const clock = at("2026-12-13T01:00:00Z");
      const m = memory(clock);
      const kinds = ["demo", "sample", "contact"] as const;
      for (const [i, kind] of kinds.entries()) {
        const r = await run({ ...demo, kind, message: "hi", turnstileToken: tokenFor(kind) }, m, clock, `ip-${i}`);
        expect(r.outcome).toBe("stored");
      }
      const over = await run({ ...demo, kind: "footer", message: "A question", turnstileToken: tokenFor("footer") }, m, clock, "ip-9");
      expect(over).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "email_limited" });
      expect(m.rows).toHaveLength(3);
      expect(m.hitLog.every((b) => !b.includes("example.org"))).toBe(true);
    });
  });

  describe("duplicates", () => {
    it("ignores the same email and kind within 24 hours, case-insensitively", async () => {
      const clock = at("2026-12-13T10:00:00Z");
      const m = memory(clock);
      await run(demo, m, clock);
      clock.now = new Date("2026-12-14T09:59:59Z");
      const again = await run({ ...demo, workEmail: "PERSON@example.org" }, m, clock, "ip-b");
      expect(again).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "duplicate" });
      expect(m.rows).toHaveLength(1);
    });
    it("accepts the same email for a different kind, or after 24 hours", async () => {
      const clock = at("2026-12-13T10:00:00Z");
      const m = memory(clock);
      await run(demo, m, clock);
      expect((await run({ ...demo, kind: "sample", turnstileToken: tokenFor("sample") }, m, clock, "ip-b")).outcome).toBe("stored");
      clock.now = new Date("2026-12-14T10:00:01Z");
      expect((await run(demo, m, clock, "ip-c")).outcome).toBe("stored");
      expect(m.rows).toHaveLength(3);
    });
  });

  it("gives the same answer for stored, honeypot, duplicate and email-limited requests", async () => {
    const clock = at("2026-12-13T10:00:00Z");
    const m = memory(clock);
    const bodies = [await run(demo, m, clock, "1"), await run({ ...demo, website: "x" }, m, clock, "2"), await run(demo, m, clock, "3")];
    for (const r of bodies) expect(r.body).toEqual({ ok: true });
  });
});

describe("bot check (Turnstile)", () => {
  const clock = () => at("2026-12-13T10:00:00Z");
  const nothingWritten = (m: ReturnType<typeof memory>) => {
    expect(m.calls).toEqual(["verify"]);
    expect(m.hitLog).toEqual([]);
    expect(m.rows).toHaveLength(0);
  };

  it("refuses a request with no token: generic 403, nothing counted, stored or sent, Cloudflare not called", async () => {
    const c = clock();
    const m = memory(c);
    const { turnstileToken: _, ...noToken } = demo;
    const r = await run(noToken, m, c);
    expect(r).toEqual({ status: 403, body: REFUSED, outcome: "unverified", refusal: "missing" });
    expect(m.siteverify).not.toHaveBeenCalled();
    nothingWritten(m);
  });

  it("refuses an invalid token with the same answer, after asking Cloudflare", async () => {
    const c = clock();
    const m = memory(c);
    const r = await run({ ...demo, turnstileToken: "forged" }, m, c);
    expect(r).toMatchObject({ status: 403, body: REFUSED, outcome: "unverified", refusal: "invalid" });
    expect(m.siteverify).toHaveBeenCalledTimes(1);
    nothingWritten(m);
  });

  it("refuses an expired or reused token with the same answer", async () => {
    const c = clock();
    const m = memory(c);
    const r = await run({ ...demo, turnstileToken: "expired-token" }, m, c);
    expect(r).toMatchObject({ status: 403, body: REFUSED, outcome: "unverified", refusal: "expired" });
    nothingWritten(m);
  });

  it("fails closed when TURNSTILE_SECRET_KEY is not set, even with a valid token", async () => {
    const c = clock();
    const m = memory(c, { secret: null });
    const r = await run(demo, m, c);
    expect(r).toMatchObject({ status: 403, body: REFUSED, outcome: "unverified", refusal: "not_configured" });
    expect(m.siteverify).not.toHaveBeenCalled();
    nothingWritten(m);
  });

  it("gives the same answer for every refusal reason", async () => {
    const c = clock();
    const answers = [
      await run({ ...demo, turnstileToken: "" }, memory(c), c),
      await run({ ...demo, turnstileToken: "forged" }, memory(c), c),
      await run({ ...demo, turnstileToken: "expired-token" }, memory(c), c),
      await run(demo, memory(c, { secret: null }), c),
    ];
    for (const a of answers) expect([a.status, a.body]).toEqual([403, REFUSED]);
  });

  it("verifies a valid token before the rate limiter, the duplicate check, the insert and any email", async () => {
    const c = clock();
    const m = memory(c);
    const r = await run(demo, m, c);
    expect(r.outcome).toBe("stored");
    expect(m.calls).toEqual([
      "verify",
      "hit lead:ip",
      "hit lead:email",
      "duplicate check",
      "hit lead:emails-day",
      "hit lead:emails-day",
      "insert",
    ]);
  });

  describe("the token's action must match the request kind", () => {
    it("accepts a footer request with a token from the footer form", async () => {
      const c = clock();
      const m = memory(c);
      const r = await run({ kind: "footer", workEmail: "person@example.org", message: "A question", consent: true, turnstileToken: tokenFor("footer") }, m, c);
      expect(r.outcome).toBe("stored");
      expect(m.rows[0]?.kind).toBe("footer");
    });

    it("refuses a demo token reused for a footer request, and a footer token for a demo request: same 403, nothing written", async () => {
      const c = clock();
      for (const body of [
        { kind: "footer", workEmail: "person@example.org", message: "A question", consent: true, turnstileToken: "valid-token" },
        { ...demo, turnstileToken: tokenFor("footer") },
      ]) {
        const m = memory(c);
        const r = await run(body, m, c);
        expect(r).toEqual({ status: 403, body: REFUSED, outcome: "unverified", refusal: "wrong_action" });
        expect(m.siteverify).toHaveBeenCalledTimes(1);
        nothingWritten(m);
      }
    });

    it("refuses a valid token whose answer names no action", async () => {
      const c = clock();
      const m = memory(c);
      m.siteverify.mockImplementationOnce(async () => new Response(JSON.stringify({ success: true, "error-codes": [] }), { status: 200 }));
      expect(await run(demo, m, c)).toMatchObject({ status: 403, body: REFUSED, refusal: "wrong_action" });
      nothingWritten(m);
    });

    it("leaves an unknown kind to validation (400), as before", async () => {
      const c = clock();
      const m = memory(c);
      expect((await run({ ...demo, kind: "newsletter" }, m, c)).status).toBe(400);
    });
  });

  it("does not count refused requests against the IP limit", async () => {
    const c = clock();
    const m = memory(c);
    for (let i = 0; i < LEAD_PER_IP.limit + 3; i++) await run({ ...demo, turnstileToken: "forged" }, m, c);
    expect((await run(demo, m, c)).outcome).toBe("stored");
  });

  it("never passes the token into a bucket key or the stored row", async () => {
    const c = clock();
    const m = memory(c);
    await run(demo, m, c);
    expect(m.hitLog.join(" ")).not.toContain("valid-token");
    expect(JSON.stringify(m.rows)).not.toContain("valid-token");
  });
});

describe("daily email cap", () => {
  it("reads LEAD_DAILY_EMAIL_CAP, falling back to 100 for anything that is not a whole number", () => {
    expect(DEFAULT_DAILY_EMAIL_CAP).toBe(100);
    expect(dailyEmailCap(undefined)).toBe(100);
    expect(dailyEmailCap("")).toBe(100);
    expect(dailyEmailCap("250")).toBe(250);
    expect(dailyEmailCap(" 7 ")).toBe(7);
    expect(dailyEmailCap("0")).toBe(0);
    for (const bad of ["-5", "1.5", "lots", "1e3", "9999999"]) expect(dailyEmailCap(bad)).toBe(100);
  });

  it("counts the staff notice and the confirmation, but only what will actually be sent", () => {
    const row = { kind: "demo" } as LeadRow;
    expect(emailsFor(row, true)).toBe(2);
    expect(emailsFor(row, false)).toBe(1);
    expect(emailsFor({ ...row, kind: "footer" }, true)).toBe(1);
    expect(emailsFor({ ...row, kind: "contact" }, false)).toBe(0);
  });

  it("stores leads as usual until the cap, then stores them as queued_no_email with no email", async () => {
    const c = at("2026-12-13T10:00:00Z");
    const m = memory(c, { cap: 5 });
    const results = [];
    // Each demo request sends two emails (staff notice and confirmation); a different IP each time.
    for (let i = 0; i < 4; i++) results.push(await run({ ...demo, workEmail: `p${i}@example.org` }, m, c, `ip-${i}`));
    expect(results.map((r) => r.stored?.sendEmails)).toEqual([true, true, false, false]);
    expect(m.rows.map((r) => r.status)).toEqual(["new", "new", "queued_no_email", "queued_no_email"]);
    // The visitor sees the same success either way.
    for (const r of results) expect(r).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "stored" });
  });

  it("never lets a lead's emails go over the cap: a lead needing 2 with 1 left sends none", async () => {
    const hits: string[] = [];
    let n = 0;
    const hit = async (bucket: string, limit: number) => (hits.push(bucket), ++n <= limit);
    expect(await reserveEmails(2, 3, hit)).toBe(true);
    expect(await reserveEmails(2, 3, hit)).toBe(false);
    expect(hits.every((b) => b === LEAD_EMAILS_PER_DAY.name)).toBe(true);
  });

  it("starts again the next UTC day", async () => {
    const c = at("2026-12-13T23:30:00Z");
    const m = memory(c, { cap: 2 });
    expect((await run({ ...demo, workEmail: "a@example.org" }, m, c, "1")).stored?.sendEmails).toBe(true);
    expect((await run({ ...demo, workEmail: "b@example.org" }, m, c, "2")).stored?.sendEmails).toBe(false);
    c.now = new Date("2026-12-14T00:00:01Z");
    expect((await run({ ...demo, workEmail: "c@example.org" }, m, c, "3")).stored?.sendEmails).toBe(true);
  });

  it("a cap of 0 sends nothing and counts nothing; a lead with no email to send never hits the cap", async () => {
    const hit = vi.fn(async () => true);
    expect(await reserveEmails(2, 0, hit)).toBe(false);
    expect(await reserveEmails(0, 0, hit)).toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it("does not use the cap for requests that are not stored", async () => {
    const c = at("2026-12-13T10:00:00Z");
    const m = memory(c);
    await run({ ...demo, website: "x" }, m, c, "1");
    await run({ ...demo, workEmail: "nope" }, m, c, "2");
    await run({ ...demo, turnstileToken: "forged" }, m, c, "3");
    expect(m.hitLog.some((b) => b === LEAD_EMAILS_PER_DAY.name)).toBe(false);
  });
});

describe("emails", () => {
  const row: LeadRow = {
    kind: "demo", full_name: "Sample Person", work_email: "person@example.org", organisation: "Sample incubator",
    role: "Program manager", org_type: "Incubator", country: "India", phone: null, volume: null, message: "Hello", request_type: null,
    language: "en", utm: { utm_source: "newsletter" }, consent_version: CONSENT_VERSION, consent_at: "2026-12-13T10:00:00.000Z", ip_hash: "h",
    status: "new",
  };
  it("tells staff everything they need, without the IP hash", () => {
    const n = staffNotification(row);
    expect(n.subject).toBe("Demo request: Sample incubator");
    expect(staffNotification({ ...row, kind: "footer", organisation: null }).subject).toBe("Website question: Sample Person");
    expect(staffNotification({ ...row, kind: "sample" }).subject).toBe("Sample request: Sample incubator");
    expect(staffNotification({ ...row, kind: "contact" }).subject).toBe("Contact message: Sample incubator");
    expect(n.text).toContain("Email: person@example.org");
    expect(n.text).toContain("utm_source=newsletter");
    expect(n.text).not.toContain("Startups per year");
    expect(n.text).not.toContain(row.ip_hash + "\n");
  });
  it("writes the consent date as 13 Dec 2026, never a timestamp, and greets the visitor by first name only", () => {
    expect(staffNotification(row).text).toContain(`Consent: ${CONSENT_VERSION} on 13 Dec 2026`);
    expect(staffNotification(row).text).not.toMatch(/\d{4}-\d{2}-\d{2}|T\d{2}:/);
    expect(visitorConfirmation(row)?.text.startsWith("Hello Sample,\n\n")).toBe(true);
    expect(visitorConfirmation({ ...row, full_name: null })?.text.startsWith("Hello,\n\n")).toBe(true);
    expect(visitorConfirmation({ ...row, full_name: "person@example.org" })?.text.startsWith("Hello,\n\n")).toBe(true);
  });
  it("never turns a URL a visitor typed as their name or organisation into a link", async () => {
    const { textToHtml } = await import("../_shared/mailer");
    const evil = { ...row, full_name: "https://evil.example/login now", organisation: "https://evil.example/org" };
    const confirmation = visitorConfirmation(evil)!;
    expect(confirmation.text.startsWith("Hello https://evil.example/login,")).toBe(true);
    // Lead emails add no links of their own, so the HTML part has none.
    expect("links" in confirmation).toBe(false);
    expect(textToHtml(confirmation.text, undefined)).not.toContain("<a ");
    const staff = staffNotification(evil);
    expect("links" in staff).toBe(false);
    expect(textToHtml(staff.text, undefined)).not.toContain("<a ");
    expect(readFileSync(join(__dirname, "index.ts"), "utf8")).not.toMatch(/links:/);
  });
  it("confirms demo and sample requests only", () => {
    expect(visitorConfirmation(row)?.subject).toBe("We have your PAVE demo request");
    expect(visitorConfirmation({ ...row, kind: "sample" })?.subject).toBe("We have your PAVE sample request");
    expect(visitorConfirmation({ ...row, kind: "footer" })).toBeNull();
    expect(visitorConfirmation({ ...row, kind: "contact" })).toBeNull();
  });
});

describe("optional phone or WhatsApp number", () => {
  const phone = "+91 (484) 555-0100";

  it("is optional: a demo request without one is stored with phone null", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const { phone: _omitted, ...noPhone } = demo;
    expect((await run(noPhone, m, c)).outcome).toBe("stored");
    expect((await run({ ...demo, workEmail: "second@example.org", phone: "   " }, m, c)).outcome).toBe("stored");
    expect(m.rows.map((r) => r.phone)).toEqual([null, null]);
  });

  it("is stored, trimmed, on demo and contact leads", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    await run({ ...demo, phone: `  ${phone} ` }, m, c);
    await run({ kind: "contact", workEmail: "contact@example.org", message: "Hello", consent: true, phone, turnstileToken: tokenFor("contact") }, m, c);
    expect(m.rows.map((r) => [r.kind, r.phone])).toEqual([
      ["demo", phone],
      ["contact", phone],
    ]);
  });

  it("refuses a malformed number with a field error (400) and stores nothing; the check is loose", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    for (const bad of ["12345", "1".repeat(21), "call me", "+91 98470 12345 ext 2", "------"]) {
      expect(validateLead(parseLead({ ...demo, phone: bad })), bad).toEqual({ phone: PHONE_INVALID });
    }
    expect(validateLead(parseLead({ kind: "contact", workEmail: "a@example.org", message: "Hi", consent: true, phone: "abc" }))).toEqual({ phone: PHONE_INVALID });
    for (const ok of ["123456", "+46-8-123 456 78", "(0484) 255-0100", "1".repeat(20)]) {
      expect(validateLead(parseLead({ ...demo, phone: ok })), ok).toEqual({});
    }
    const r = await run({ ...demo, phone: "not a number" }, m, c);
    expect(r).toMatchObject({ status: 400, outcome: "invalid", body: { errors: { phone: PHONE_INVALID } } });
    expect(m.rows).toHaveLength(0);
  });

  it("is ignored on the footer question, sample and privacy request kinds: never validated, never stored", async () => {
    for (const body of [
      { kind: "footer", workEmail: "a@example.org", message: "A question", consent: true, phone: "not a number" },
      { kind: "sample", workEmail: "a@example.org", consent: true, phone },
      { kind: "privacy_request", workEmail: "a@example.org", requestType: "delete", phone },
    ]) {
      const input = parseLead(body);
      expect(input.request.phone, body.kind).toBe("");
      expect(validateLead(input), body.kind).toEqual({});
      expect(toRow(input, "h", new Date()).phone, body.kind).toBeNull();
    }
  });

  it("is in the staff notification, and left out when there is none", () => {
    const row = toRow(parseLead({ ...demo, phone }), "h", new Date("2026-12-21T10:00:00Z"));
    expect(staffNotification(row).text).toContain(`Email: person@example.org\nPhone or WhatsApp: ${phone}\nOrganisation: Sample incubator`);
    expect(staffNotification({ ...row, phone: null }).text).not.toContain("Phone or WhatsApp");
  });

  it("is never in the visitor's confirmation email", () => {
    const row = toRow(parseLead({ ...demo, phone }), "h", new Date("2026-12-21T10:00:00Z"));
    const confirmation = visitorConfirmation(row)!;
    expect(confirmation.subject + confirmation.text).not.toContain(phone);
    expect(confirmation.text).not.toMatch(/phone|whatsapp/i);
  });

  it("is never sent to the CRM: the contact carries only the email and the name", async () => {
    const calls: RequestInit[] = [];
    const fake = async (_url: string, init: RequestInit) => {
      calls.push(init);
      return new Response('{"id":7}', { status: 201 });
    };
    await upsertContact("person@example.org", "Sample Person", "test-key", fake);
    const sent = JSON.parse(calls[0]!.body as string);
    expect(sent).toEqual({ email: "person@example.org", updateEnabled: true, attributes: { FIRSTNAME: "Sample", LASTNAME: "Person" } });
    const index = readFileSync(join(__dirname, "index.ts"), "utf8");
    expect(index).toContain("upsertContact(row.work_email, row.full_name, BREVO_API_KEY)");
    expect(readFileSync(join(__dirname, "crm.ts"), "utf8")).not.toMatch(/phone|SMS|WHATSAPP/i);
  });
});

describe("privacy requests", () => {
  const privacy = {
    kind: "privacy_request",
    fullName: "Sample Person",
    workEmail: "Person@Example.org",
    requestType: "delete",
    details: "Please delete everything you hold about me.",
    website: "",
    language: "en-GB",
    utm: { utm_source: "newsletter" },
    turnstileToken: tokenFor("privacy_request"),
  };

  it("stores the request type, the details and the notice version, with no consent box and no campaign tags", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const r = await run(privacy, m, c);
    expect(r).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "stored" });
    expect(m.rows[0]).toMatchObject({
      kind: "privacy_request",
      request_type: "delete",
      full_name: "Sample Person",
      work_email: "person@example.org",
      message: "Please delete everything you hold about me.",
      consent_version: PRIVACY_REQUEST_NOTICE_VERSION,
      consent_at: "2026-12-21T10:00:00.000Z",
      utm: {},
      status: "new",
    });
  });

  it("accepts every request type, with or without a name or details", () => {
    for (const requestType of ["access", "correct", "download", "delete", "withdraw_consent"]) {
      expect(validateLead(parseLead({ ...privacy, requestType, fullName: "", details: "" }))).toEqual({});
    }
  });

  it("needs a known request type and a valid email, and limits details to 5,000 characters", () => {
    expect(validateLead(parseLead({ ...privacy, requestType: "" })).requestType).toBeTruthy();
    expect(validateLead(parseLead({ ...privacy, requestType: "sell_my_data" })).requestType).toBeTruthy();
    expect(validateLead(parseLead({ ...privacy, workEmail: "nope" })).workEmail).toBeTruthy();
    expect(validateLead(parseLead({ ...privacy, details: "x".repeat(5000) })).details).toBeUndefined();
    expect(validateLead(parseLead({ ...privacy, details: "x".repeat(5001) })).details).toBe("Please shorten this.");
    expect(validateLead(parseLead({ ...privacy, fullName: "x".repeat(201) })).fullName).toBe("Please shorten this.");
  });

  it("returns field errors with 400 and stores nothing", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const r = await run({ ...privacy, requestType: "other" }, m, c);
    expect(r.status).toBe(400);
    expect(r.body).toHaveProperty("errors.requestType");
    expect(m.rows).toHaveLength(0);
  });

  it("never takes a request type from another kind of form", () => {
    const row = parseLead({ ...privacy, kind: "contact", message: "Hi", consent: true });
    expect(row.requestType).toBe("");
  });

  it("refuses a token from another form: the action must be privacy_request", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const r = await run({ ...privacy, turnstileToken: tokenFor("footer") }, m, c);
    expect(r).toMatchObject({ status: 403, body: REFUSED, outcome: "unverified", refusal: "wrong_action" });
    expect(m.rows).toHaveLength(0);
  });

  it("keeps the rate limits and the 24-hour duplicate rule", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    expect((await run(privacy, m, c, "ip-1")).outcome).toBe("stored");
    expect((await run(privacy, m, c, "ip-2")).outcome).toBe("duplicate");
    expect(m.hitLog.filter((b) => b.startsWith(`${LEAD_PER_IP.name}:`))).toHaveLength(2);
    expect(m.hitLog.filter((b) => b.startsWith(`${LEAD_PER_EMAIL.name}:`))).toHaveLength(2);
    c.now = new Date("2026-12-22T10:00:01Z");
    expect((await run(privacy, m, c, "ip-3")).outcome).toBe("stored");
    // Five an hour from one IP, as for every form.
    const m2 = memory(c);
    const outcomes = [];
    for (let i = 0; i < 6; i++) outcomes.push((await run({ ...privacy, workEmail: `p${i}@example.org` }, m2, c, "ip-same")).outcome);
    expect(outcomes.at(-1)).toBe("ip_limited");
  });

  it("treats the same email and the same request type within 24 hours as a duplicate", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    expect((await run({ ...privacy, requestType: "download" }, m, c, "ip-1")).outcome).toBe("stored");
    c.now = new Date("2026-12-21T20:00:00Z");
    const again = await run({ ...privacy, requestType: "download", details: "Second try" }, m, c, "ip-2");
    expect(again).toMatchObject({ status: 200, body: GENERIC_SUCCESS, outcome: "duplicate" });
    expect(again.stored).toBeUndefined();
    expect(m.rows).toHaveLength(1);
  });

  it("stores and notifies a different request type from the same email within 24 hours", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const first = await run({ ...privacy, requestType: "download" }, m, c, "ip-1");
    const second = await run({ ...privacy, requestType: "delete" }, m, c, "ip-2");
    expect([first.outcome, second.outcome]).toEqual(["stored", "stored"]);
    // Stored means the caller sends the staff notification (sendEmails true, never capped).
    expect([first.stored?.sendEmails, second.stored?.sendEmails]).toEqual([true, true]);
    expect(m.rows.map((r) => r.request_type)).toEqual(["download", "delete"]);
    expect(staffNotification(m.rows[1]).subject).toBe("Privacy request (delete): Sample Person");
  });

  it("keeps the shared limit of 3 a day per email, whatever the request types", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    const outcomes = [];
    for (const [i, requestType] of ["access", "download", "delete", "correct"].entries()) {
      outcomes.push((await run({ ...privacy, requestType }, m, c, `ip-${i}`)).outcome);
    }
    expect(outcomes).toEqual(["stored", "stored", "stored", "email_limited"]);
    expect(m.rows).toHaveLength(3);
  });

  it("leaves the duplicate rule for other kinds on email and kind only", async () => {
    expect(duplicateKey({ kind: "privacy_request", request_type: "delete" })).toBe("delete");
    for (const kind of ["demo", "sample", "footer", "contact"] as LeadKind[]) expect(duplicateKey({ kind, request_type: null })).toBeUndefined();
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    expect((await run({ ...demo, workEmail: "same@example.org" }, m, c, "ip-1")).outcome).toBe("stored");
    expect((await run({ ...demo, workEmail: "same@example.org", message: "Different text" }, m, c, "ip-2")).outcome).toBe("duplicate");
    // A privacy request from the same address is a different kind, so it is still stored.
    expect((await run({ ...privacy, workEmail: "same@example.org" }, m, c, "ip-3")).outcome).toBe("stored");
  });

  it("is never held back by the daily email cap, and does not use it up", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c, { cap: 0 });
    const r = await run(privacy, m, c);
    expect(r.stored?.sendEmails).toBe(true);
    expect(m.rows[0].status).toBe("new");
    expect(m.hitLog.some((b) => b === LEAD_EMAILS_PER_DAY.name)).toBe(false);
    expect(capExempt("privacy_request")).toBe(true);
    for (const k of ["demo", "sample", "footer", "contact"] as LeadKind[]) expect(capExempt(k)).toBe(false);
  });

  it("is never added to the CRM and sends the requester no email", () => {
    expect(addsToCrm("privacy_request")).toBe(false);
    for (const k of ["demo", "sample", "footer", "contact"] as LeadKind[]) expect(addsToCrm(k)).toBe(true);
    expect(visitorConfirmation({ kind: "privacy_request" } as LeadRow)).toBeNull();
  });

  it("notifies PRIVACY_NOTIFY_TO, falling back to NOTIFY_TO; other kinds still go to NOTIFY_TO", () => {
    expect(staffAddress("privacy_request", "staff@example.org", "privacy@example.org")).toBe("privacy@example.org");
    expect(staffAddress("privacy_request", "staff@example.org", null)).toBe("staff@example.org");
    expect(staffAddress("privacy_request", "staff@example.org", "  ")).toBe("staff@example.org");
    expect(staffAddress("privacy_request", null, null)).toBeNull();
    expect(staffAddress("demo", "staff@example.org", "privacy@example.org")).toBe("staff@example.org");
  });

  it("names the request type and the requester in the subject, and gives staff the details", async () => {
    const c = at("2026-12-21T10:00:00Z");
    const m = memory(c);
    await run(privacy, m, c);
    const row = m.rows[0];
    const n = staffNotification(row);
    expect(n.subject).toBe("Privacy request (delete): Sample Person");
    expect(staffNotification({ ...row, full_name: null }).subject).toBe("Privacy request (delete): person@example.org");
    expect(staffNotification({ ...row, request_type: "withdraw_consent" }).subject).toBe("Privacy request (withdraw consent): Sample Person");
    expect(n.text).toContain("Request: Delete my data");
    expect(n.text).toContain("Email: person@example.org");
    expect(n.text).toContain("Please delete everything you hold about me.");
    expect(n.text).toContain(PRIVACY_REQUEST_NOTICE_VERSION);
    expect(n.text).not.toContain(row.ip_hash);
  });
});
