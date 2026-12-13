import { describe, expect, it } from "vitest";
import { saltedHash } from "../_shared/ratelimit";
import {
  CONSENT_VERSION,
  GENERIC_SUCCESS,
  LEAD_PER_EMAIL,
  LEAD_PER_IP,
  type LeadDeps,
  type LeadKind,
  type LeadRow,
  parseLead,
  processLead,
  staffNotification,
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
  volume: "26–100",
  message: "",
  consent: true,
  website: "",
  language: "en-GB",
  utm: { utm_source: "newsletter", utm_campaign: "launch", other: "dropped" },
};

/** An in-memory stand-in for the database: rate-limit windows that respect a fake clock, and a leads table. */
function memory(clock: { now: Date }) {
  const counts = new Map<string, number>();
  const rows: (LeadRow & { id: string })[] = [];
  const hitLog: string[] = [];
  const deps: LeadDeps = {
    hit: async (bucket, limit, windowSeconds) => {
      hitLog.push(bucket);
      const key = `${bucket}@${Math.floor(clock.now.getTime() / 1000 / windowSeconds)}`;
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n <= limit;
    },
    hashEmail: (email) => saltedHash(email, "test-salt"),
    hasRecent: async (email: string, kind: LeadKind, since: Date) =>
      rows.some((r) => r.work_email === email && r.kind === kind && new Date(r.consent_at) >= since),
    insert: async (row) => {
      const id = `lead-${rows.length + 1}`;
      rows.push({ ...row, id });
      return id;
    },
  };
  return { deps, rows, hitLog };
}

const at = (iso: string) => ({ now: new Date(iso) });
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
  it("needs only email and consent for the shorter forms; contact also needs a message", () => {
    expect(validateLead(parseLead({ kind: "footer", workEmail: "a@example.org", consent: true }))).toEqual({});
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
        const r = await run({ ...demo, kind, message: "hi" }, m, clock, `ip-${i}`);
        expect(r.outcome).toBe("stored");
      }
      const over = await run({ ...demo, kind: "footer" }, m, clock, "ip-9");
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
      expect((await run({ ...demo, kind: "sample" }, m, clock, "ip-b")).outcome).toBe("stored");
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

describe("emails", () => {
  const row: LeadRow = {
    kind: "demo", full_name: "Sample Person", work_email: "person@example.org", organisation: "Sample incubator",
    role: "Program manager", org_type: "Incubator", country: "India", volume: null, message: "Hello",
    language: "en", utm: { utm_source: "newsletter" }, consent_version: CONSENT_VERSION, consent_at: "2026-12-13T10:00:00.000Z", ip_hash: "h",
  };
  it("tells staff everything they need, without the IP hash", () => {
    const n = staffNotification(row);
    expect(n.subject).toBe("Demo request: Sample incubator");
    expect(n.text).toContain("Email: person@example.org");
    expect(n.text).toContain("utm_source=newsletter");
    expect(n.text).not.toContain("Startups per year");
    expect(n.text).not.toContain(row.ip_hash + "\n");
  });
  it("confirms demo and sample requests only", () => {
    expect(visitorConfirmation(row)?.subject).toBe("We have your PAVE demo request");
    expect(visitorConfirmation({ ...row, kind: "sample" })?.subject).toBe("We have your PAVE sample request");
    expect(visitorConfirmation({ ...row, kind: "footer" })).toBeNull();
    expect(visitorConfirmation({ ...row, kind: "contact" })).toBeNull();
  });
});
