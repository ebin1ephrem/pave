import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { headersFor, MAILTO_UNSUBSCRIBE, type MailHeaders, ownHeadersFor } from "./mail-headers";
import {
  BAD_SENDER,
  BREVO_URL,
  chosenProvider,
  HEADERS_DROPPED,
  MAX_RETRY_DELAY_MS,
  NO_PROVIDER,
  NO_SENDER,
  parseSender,
  providerOf,
  RESEND_REPLY_TO,
  RESEND_URL,
  RETRY_DELAY_MS,
  senderAllowed,
  sendMail,
  textToHtml,
} from "./mailer";

// Fake keys only: fetch is mocked in every test, so nothing leaves the test.
const RESEND_KEY = "test-resend-key";
const BREVO_KEY = "test-brevo-key";
const RESEND = { RESEND_API_KEY: RESEND_KEY, EMAIL_FROM: "PAVE <team@getpave.si>" };
const BREVO = { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: BREVO_KEY, EMAIL_FROM: "PAVE <team@example.org>" };

const mail = { to: "visitor@example.org", subject: "Hello", text: "Body", idempotencyKey: "outbox-1" };
const ONE_CLICK = "https://project.supabase.co/functions/v1/pave?action=unsubscribe_reminders_one_click&token=abc.def";

type Call = { url: string; init: RequestInit };

/** A fetch that answers with the given responses in turn (the last one repeats) and records each call. */
function fakeFetch(...answers: { status: number; body?: string; headers?: Record<string, string> }[]) {
  const list = answers.length ? answers : [{ status: 200 }];
  const calls: Call[] = [];
  const fn = async (url: string, init: RequestInit) => {
    const a = list[Math.min(calls.length, list.length - 1)]!;
    calls.push({ url, init });
    return new Response(a.body ?? "{}", { status: a.status, headers: a.headers });
  };
  return Object.assign(fn, { calls });
}

const bodyOf = (c: Call) => JSON.parse(c.init.body as string);
const headersOf = (c: Call) => c.init.headers as Record<string, string>;
const noSleep = () => vi.fn(async (_ms: number) => {});

/** Runs one send with a silent warn and an instant sleep, and returns everything to check. */
async function send(m: Parameters<typeof sendMail>[0], s: Parameters<typeof sendMail>[1], f = fakeFetch()) {
  const warn = vi.fn();
  const sleep = noSleep();
  const result = await sendMail(m, s, f, warn, sleep);
  return { result, calls: f.calls, warn, sleep };
}

/** Everything the send left behind that could be logged or stored. */
const traces = (r: Awaited<ReturnType<typeof send>>) => JSON.stringify([r.result, r.warn.mock.calls]);

describe("provider switch (EMAIL_PROVIDER)", () => {
  it("uses Resend by default, and Brevo only when EMAIL_PROVIDER says brevo", () => {
    expect(chosenProvider({})).toBe("resend");
    expect(chosenProvider({ EMAIL_PROVIDER: "resend" })).toBe("resend");
    expect(chosenProvider({ EMAIL_PROVIDER: " Brevo " })).toBe("brevo");
    expect(chosenProvider({ EMAIL_PROVIDER: "something-else" })).toBe("resend");
  });

  it("is ready only when the chosen provider's key is set; it never switches to the other provider on its own", () => {
    expect(providerOf({ RESEND_API_KEY: "r", BREVO_API_KEY: "b" })).toBe("resend");
    expect(providerOf({ EMAIL_PROVIDER: "brevo", RESEND_API_KEY: "r", BREVO_API_KEY: "b" })).toBe("brevo");
    expect(providerOf({ BREVO_API_KEY: "b" })).toBeNull();
    expect(providerOf({ EMAIL_PROVIDER: "brevo", RESEND_API_KEY: "r" })).toBeNull();
    expect(providerOf({ RESEND_API_KEY: "  " })).toBeNull();
  });
});

describe("Resend (the default)", () => {
  it("sends one email to Resend's API with the key, the idempotency key and every field", async () => {
    const r = await send(mail, RESEND, fakeFetch({ status: 200, body: '{"id":"e1"}' }));
    expect(r.result).toEqual({ status: "sent", detail: "Sent through the email provider (resend)", provider: "resend" });
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.url).toBe(RESEND_URL);
    expect(r.calls[0]!.url).toBe("https://api.resend.com/emails");
    expect(r.calls[0]!.init.method).toBe("POST");
    expect(headersOf(r.calls[0]!)).toEqual({
      Authorization: `Bearer ${RESEND_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "outbox-1",
    });
    expect(bodyOf(r.calls[0]!)).toEqual({
      from: "PAVE <team@getpave.si>",
      to: ["visitor@example.org"],
      reply_to: "hello@getpave.si",
      subject: "Hello",
      html: textToHtml("Body", undefined),
      text: "Body",
    });
    expect(RESEND_REPLY_TO).toBe("hello@getpave.si");
  });

  it("keeps a reply-to the email names itself (a lead's staff notification replies to the visitor)", async () => {
    const r = await send({ ...mail, replyTo: "visitor@example.org" }, RESEND);
    expect(bodyOf(r.calls[0]!).reply_to).toBe("visitor@example.org");
  });

  it("always sends an Idempotency-Key, taken from the message's own id", async () => {
    for (const key of ["outbox-6f1c2a9e-0000-4000-8000-000000000001", "lead-abc-staff", "lead-abc-confirmation"]) {
      const r = await send({ ...mail, idempotencyKey: key }, RESEND);
      expect(headersOf(r.calls[0]!)["Idempotency-Key"]).toBe(key);
    }
  });

  it("never puts a List-Unsubscribe header on a service email", async () => {
    for (const template of ["invitation", "checkpoint_opened", "evidence_requested", "checkpoint_reopened"]) {
      // Even with a one-click link at hand, only reminders get a header.
      const r = await send({ ...mail, headers: ownHeadersFor(template, ONE_CLICK) }, RESEND);
      expect(bodyOf(r.calls[0]!), template).not.toHaveProperty("headers");
      expect(JSON.stringify(r.calls[0]!.init), template).not.toMatch(/list-unsubscribe/i);
    }
    // A lead email sets no headers at all.
    const lead = await send(mail, RESEND);
    expect(JSON.stringify(lead.calls[0]!.init)).not.toMatch(/list-unsubscribe/i);
  });

  it("keeps a reminder's own unsubscribe header exactly as before: the one-click link and List-Unsubscribe-Post", async () => {
    const r = await send({ ...mail, headers: ownHeadersFor("reminder", ONE_CLICK) }, RESEND);
    expect(bodyOf(r.calls[0]!).headers).toEqual({ "List-Unsubscribe": `<${ONE_CLICK}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect(ownHeadersFor("reminder", ONE_CLICK)).toEqual(headersFor("reminder", ONE_CLICK));
    // Without a one-click link (no UNSUBSCRIBE_SECRET) a reminder keeps the mailto, as before.
    const fallback = await send({ ...mail, headers: ownHeadersFor("reminder", null) }, RESEND);
    expect(bodyOf(fallback.calls[0]!).headers).toEqual({ "List-Unsubscribe": `<${MAILTO_UNSUBSCRIBE}>` });
  });

  describe("errors", () => {
    it("tries a 429 once more after Resend's Retry-After, with the same idempotency key", async () => {
      const f = fakeFetch(
        { status: 429, body: '{"statusCode":429,"name":"rate_limit_exceeded","message":"Too many requests to visitor@example.org"}', headers: { "retry-after": "1" } },
        { status: 200 },
      );
      const r = await send(mail, RESEND, f);
      expect(r.result).toMatchObject({ status: "sent", provider: "resend" });
      expect(r.calls).toHaveLength(2);
      expect(r.sleep).toHaveBeenCalledWith(1000);
      expect(r.calls.map((c) => headersOf(c)["Idempotency-Key"])).toEqual(["outbox-1", "outbox-1"]);
    });

    it("gives up after the second 429 and reports it as failed and retryable, with the status and error name only", async () => {
      const f = fakeFetch({ status: 429, body: '{"name":"rate_limit_exceeded","message":"Slow down for visitor@example.org"}', headers: { "retry-after": "30" } });
      const r = await send(mail, RESEND, f);
      expect(r.result).toEqual({ status: "failed", detail: "Email provider (resend) answered 429 (rate_limit_exceeded)", provider: "resend", retryable: true });
      expect(r.calls).toHaveLength(2);
      expect(r.sleep).toHaveBeenCalledWith(MAX_RETRY_DELAY_MS);
    });

    it("does not try the daily limit again: the email fails like a Brevo error did, and nothing throws", async () => {
      const f = fakeFetch({ status: 429, body: '{"statusCode":429,"name":"daily_quota_exceeded","message":"You have reached your daily email sending quota."}' });
      const r = await send(mail, RESEND, f);
      expect(r.result).toEqual({ status: "failed", detail: "Email provider (resend) answered 429 (daily_quota_exceeded)", provider: "resend", retryable: true });
      expect(r.calls).toHaveLength(1);
      expect(r.sleep).not.toHaveBeenCalled();
    });

    it("tries a 5xx once more, then reports it with the status and error name only", async () => {
      const f = fakeFetch({ status: 503, body: '{"name":"internal_server_error","message":"Could not send Body to visitor@example.org"}' });
      const r = await send(mail, RESEND, f);
      expect(r.result).toEqual({ status: "failed", detail: "Email provider (resend) answered 503 (internal_server_error)", provider: "resend", retryable: true });
      expect(r.calls).toHaveLength(2);
      expect(r.sleep).toHaveBeenCalledWith(RETRY_DELAY_MS);
    });

    it("recovers when the retry of a 5xx succeeds", async () => {
      const r = await send(mail, RESEND, fakeFetch({ status: 500, body: "not json" }, { status: 200 }));
      expect(r.result.status).toBe("sent");
      expect(r.calls).toHaveLength(2);
    });

    it("does not retry a 4xx that is the request's own fault, and names an unreadable error as unknown_error", async () => {
      const r = await send(mail, RESEND, fakeFetch({ status: 422, body: "<html>bad</html>" }));
      expect(r.result).toEqual({ status: "failed", detail: "Email provider (resend) answered 422 (unknown_error)", provider: "resend", retryable: false });
      expect(r.calls).toHaveLength(1);
    });

    it("never throws when Resend cannot be reached, and keeps the exception's text out of the detail", async () => {
      const calls: RequestInit[] = [];
      const warn = vi.fn();
      const result = await sendMail(
        mail,
        RESEND,
        async (_u, init) => {
          calls.push(init);
          throw new Error("connect failed for visitor@example.org");
        },
        warn,
        noSleep(),
      );
      expect(result).toEqual({ status: "failed", detail: "Email provider (resend) could not be reached (network_error)", provider: "resend", retryable: true });
      expect(calls).toHaveLength(2);
    });

    it("never logs or stores the key, the recipient or the email body", async () => {
      const secretMail = { ...mail, to: "founder@school.example", subject: "Private subject", text: "Private body text" };
      for (const answer of [
        { status: 429, body: '{"name":"daily_quota_exceeded","message":"founder@school.example Private body text"}' },
        { status: 500, body: '{"name":"application_error","message":"Private subject"}' },
        { status: 403, body: '{"name":"invalid_api_key","message":"test-resend-key is not valid"}' },
      ]) {
        const r = await send(secretMail, RESEND, fakeFetch(answer));
        const out = traces(r);
        for (const secret of [RESEND_KEY, "founder@school.example", "Private subject", "Private body text"]) expect(out).not.toContain(secret);
      }
    });
  });

  describe("settings", () => {
    it("sends nothing without RESEND_API_KEY, logs a configuration error naming the setting, and does not use Brevo instead", async () => {
      const r = await send(mail, { EMAIL_FROM: "team@getpave.si", BREVO_API_KEY: BREVO_KEY });
      expect(r.result).toEqual({ status: "skipped", detail: `${NO_PROVIDER} (RESEND_API_KEY is not set)`, provider: null });
      expect(r.calls).toHaveLength(0);
      expect(r.warn).toHaveBeenCalledWith(expect.stringContaining("configuration error"));
      expect(r.warn).toHaveBeenCalledWith(expect.stringContaining("RESEND_API_KEY is not set"));
    });

    it("sends nothing when EMAIL_FROM is not set", async () => {
      const r = await send(mail, { RESEND_API_KEY: RESEND_KEY });
      expect(r.result).toMatchObject({ status: "skipped", detail: NO_SENDER });
      expect(r.calls).toHaveLength(0);
    });

    it("refuses a sender that is not an @getpave.si address, with a clear logged error and no call to Resend", async () => {
      for (const from of ["team@example.org", "PAVE <team@merstra.com>", "team@getpave.si.example.org", "team@notgetpave.si", "team@mail.getpave.si", "getpave.si"]) {
        const r = await send(mail, { RESEND_API_KEY: RESEND_KEY, EMAIL_FROM: from });
        expect(r.result, from).toEqual({ status: "failed", detail: BAD_SENDER, provider: "resend" });
        expect(r.calls, from).toHaveLength(0);
        expect(r.warn, from).toHaveBeenCalledWith(`Email configuration error: ${BAD_SENDER}.`);
      }
      expect(BAD_SENDER).toContain("@getpave.si");
    });

    it("accepts an @getpave.si sender, bare or with a name, in any letter case", () => {
      for (const from of ["hello@getpave.si", "PAVE <hello@getpave.si>", '"PAVE by Merstra" <Team@GetPave.si>']) expect(senderAllowed(from), from).toBe(true);
    });
  });
});

describe("EMAIL_PROVIDER=brevo: the old Brevo path", () => {
  it("sends through Brevo's transactional API exactly as before, with our mailto header on a service email", async () => {
    const r = await send({ ...mail, replyTo: "reply@example.org" }, { ...BREVO, RESEND_API_KEY: RESEND_KEY }, fakeFetch({ status: 201, body: '{"messageId":"m1"}' }));
    expect(r.result).toEqual({ status: "sent", detail: "Sent through the email provider (brevo)", provider: "brevo" });
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.url).toBe(BREVO_URL);
    expect(r.calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(headersOf(r.calls[0]!)).toEqual({ "api-key": BREVO_KEY, "Content-Type": "application/json", Accept: "application/json" });
    expect(bodyOf(r.calls[0]!)).toEqual({
      sender: { name: "PAVE", email: "team@example.org" },
      to: [{ email: "visitor@example.org" }],
      subject: "Hello",
      textContent: "Body",
      replyTo: { email: "reply@example.org" },
      headers: { "List-Unsubscribe": `<${MAILTO_UNSUBSCRIBE}>` },
    });
  });

  it("gives a reminder its one-click header, and every other email the mailto, as before", async () => {
    const reminder = await send({ ...mail, headers: ownHeadersFor("reminder", ONE_CLICK) }, BREVO);
    expect(bodyOf(reminder.calls[0]!).headers).toEqual({ "List-Unsubscribe": `<${ONE_CLICK}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    for (const headers of [ownHeadersFor("invitation", null), ownHeadersFor("checkpoint_opened", ONE_CLICK), ownHeadersFor("evidence_requested", null), undefined]) {
      const r = await send({ ...mail, headers }, BREVO);
      expect(bodyOf(r.calls[0]!).headers).toEqual({ "List-Unsubscribe": "<mailto:hello@getpave.si?subject=Unsubscribe>" });
    }
  });

  it("keeps any sender domain (the getpave.si rule is for Resend) and sends no idempotency key", async () => {
    const r = await send(mail, BREVO);
    expect(r.result.status).toBe("sent");
    expect(JSON.stringify(r.calls[0]!.init)).not.toContain("Idempotency-Key");
  });

  it("sends nothing without BREVO_API_KEY", async () => {
    const r = await send(mail, { EMAIL_PROVIDER: "brevo", RESEND_API_KEY: RESEND_KEY, EMAIL_FROM: "team@getpave.si" });
    expect(r.result).toMatchObject({ status: "skipped", provider: null, detail: `${NO_PROVIDER} (BREVO_API_KEY is not set)` });
    expect(r.calls).toHaveLength(0);
  });

  it("reports a provider error without the recipient's full address, and makes one call only", async () => {
    const r = await send(mail, BREVO, fakeFetch({ status: 400, body: '{"message":"visitor@example.org is blocked"}' }));
    expect(r.result.status).toBe("failed");
    expect(r.result.detail).toContain("400");
    expect(r.result.detail).not.toContain("visitor@example.org");
    expect(r.result.detail).toContain("v***@example.org");
    expect(r.calls).toHaveLength(1);
  });

  it("never throws when Brevo cannot be reached", async () => {
    const r = await sendMail(mail, BREVO, async () => {
      throw new Error("network down");
    }, vi.fn());
    expect(r).toMatchObject({ status: "failed", provider: "brevo" });
  });
});

describe("headers that are not valid, or refused (both providers)", () => {
  for (const [name, settings] of [["resend", RESEND], ["brevo", BREVO]] as const) {
    it(`${name}: leaves a header that is not valid off, still sends, and warns without an address`, async () => {
      const invalid: MailHeaders[] = [
        { "List-Unsubscribe": "<http://insecure.example.org/x>" },
        { "List-Unsubscribe": "<mailto:a@example.org>\r\nBcc: visitor@example.org" },
        { "Bad Name": "x" },
      ];
      for (const headers of invalid) {
        const r = await send({ ...mail, headers }, settings, fakeFetch({ status: 201 }));
        expect(r.result).toMatchObject({ status: "sent" });
        expect(bodyOf(r.calls[0]!).headers).toBeUndefined();
        expect(r.warn).toHaveBeenCalledWith(expect.stringContaining(HEADERS_DROPPED));
        expect(JSON.stringify(r.warn.mock.calls)).not.toContain("@example.org");
      }
    });

    it(`${name}: sends again without headers when the provider refuses them, and warns`, async () => {
      const f = fakeFetch({ status: 400, body: '{"message":"Invalid headers"}' }, { status: 201 });
      const r = await send({ ...mail, headers: headersFor("reminder", ONE_CLICK) }, settings, f);
      expect(r.result).toMatchObject({ status: "sent" });
      expect(r.calls).toHaveLength(2);
      expect(bodyOf(r.calls[1]!).headers).toBeUndefined();
      expect(r.warn).toHaveBeenCalledWith(expect.stringContaining("refused it (400)"));
    });
  }
});

describe("parseSender", () => {
  it("reads a name and address or a bare address", () => {
    expect(parseSender("PAVE <team@example.org>")).toEqual({ name: "PAVE", email: "team@example.org" });
    expect(parseSender('"PAVE by Merstra" <team@example.org>')).toEqual({ name: "PAVE by Merstra", email: "team@example.org" });
    expect(parseSender("team@example.org")).toEqual({ email: "team@example.org" });
  });
});

describe("textToHtml", () => {
  it("escapes the text, keeps paragraphs and line breaks, and makes the template's links clickable", () => {
    const html = textToHtml("Hello <b>Asha</b> & team,\n\nSign in: https://getpave.si/sign-in.\nThanks", ["https://getpave.si/sign-in"]);
    expect(html).toContain("Hello &lt;b&gt;Asha&lt;/b&gt; &amp; team,</p>");
    expect(html).toContain('Sign in: <a href="https://getpave.si/sign-in">https://getpave.si/sign-in</a>.<br>Thanks');
    expect(html).not.toContain("<b>");
  });

  it("makes no link at all when the template added none", () => {
    const html = textToHtml("Sign in: https://getpave.si/sign-in");
    expect(html).toContain("Sign in: https://getpave.si/sign-in");
    expect(html).not.toContain("<a ");
  });

  it("renders a name that contains a URL as plain text, even next to a real link", () => {
    const text = "Hello https://evil.example/login,\n\nOpen: https://getpave.si/founder/assessment";
    const html = textToHtml(text, ["https://getpave.si/founder/assessment"]);
    expect(html).toContain("Hello https://evil.example/login,</p>");
    expect(html).not.toContain('href="https://evil.example');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('<a href="https://getpave.si/founder/assessment">');
  });

  it("does not link a longer URL that only starts with an allowed one, or a non-http link", () => {
    const html = textToHtml("https://getpave.si/sign-in.evil.example/x javascript:alert(1)", ["https://getpave.si/sign-in", "javascript:alert(1)"]);
    expect(html).not.toContain("<a ");
  });

  it("matches a link with & in it after escaping", () => {
    const url = "https://auth.example.org/verify?token=a&type=magiclink";
    expect(textToHtml(`Open:\n${url}`, [url])).toContain(`<a href="${url.replace("&", "&amp;")}">`);
  });
});

describe("source rules", () => {
  const dir = __dirname;
  const read = (p: string) => readFileSync(join(dir, p), "utf8");

  it("reads the email secrets only through Deno.env.get, by name, in the two functions", () => {
    for (const f of ["../pave/index.ts", "../lead/index.ts"]) {
      const src = read(f);
      for (const name of ["EMAIL_PROVIDER", "RESEND_API_KEY", "EMAIL_FROM"]) expect(src, `${f} ${name}`).toContain(`Deno.env.get("${name}")`);
    }
    expect(read("mailer.ts")).not.toMatch(/Deno\./);
  });

  it("sends every service email through sendMail with an idempotency key from the message's own id", () => {
    const pave = read("../pave/index.ts");
    const lead = read("../lead/index.ts");
    expect(pave).toContain("idempotencyKey: `outbox-${row.id}`");
    expect(lead).toContain("idempotencyKey: `lead-${id}-staff`");
    expect(lead).toContain("idempotencyKey: `lead-${id}-confirmation`");
    expect(pave).toContain("headers: ownHeadersFor(row.template, oneClick)");
    // No function posts to a provider's sending API itself.
    for (const src of [pave, lead]) expect(src).not.toMatch(/api\.resend\.com|api\.brevo\.com\/v3\/smtp/);
  });

  it("leaves the Brevo CRM contact sync as it was", () => {
    expect(read("../lead/crm.ts")).toContain('const BASE = "https://api.brevo.com/v3/contacts";');
    expect(read("../lead/index.ts")).toContain("if (BREVO_API_KEY && addsToCrm(row.kind)) {");
  });
});
