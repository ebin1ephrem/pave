import { describe, expect, it } from "vitest";
import {
  failureMessage,
  FOOTER_MESSAGE_MAX,
  leadEndpoint,
  leadHost,
  PHONE_INVALID,
  submitDemoRequest,
  submitFooterQuestion,
  utmFrom,
  validateDemoRequest,
  validateFooterQuestion,
  validPhone,
  type DemoRequest,
} from "./demo-request";

const valid: DemoRequest = {
  fullName: "Sample Person",
  workEmail: "person@example.org",
  organisation: "Sample incubator",
  role: "Program manager",
  orgType: "Incubator",
  country: "India",
  phone: "",
  volume: "",
  message: "",
  consent: true,
};

const extras = { honeypot: "", language: "en-GB", utm: { utm_source: "newsletter" }, turnstileToken: "token-from-widget" };

function fakeFetch(status: number, body = "{}") {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  };
  return Object.assign(fn, { calls });
}

describe("validateDemoRequest", () => {
  it("accepts a complete request with optional fields empty", () => {
    expect(validateDemoRequest(valid)).toEqual({});
  });

  it("uses the copy's wording for each error", () => {
    const e = validateDemoRequest({ ...valid, fullName: " ", workEmail: "nope", orgType: "", consent: false });
    expect(e).toEqual({
      fullName: "This field is required.",
      workEmail: "Please enter your work email.",
      orgType: "Please choose an organisation type.",
      consent: "This field is required.",
    });
  });

  it("lists errors in form order so focus goes to the first one", () => {
    const e = validateDemoRequest({ ...valid, country: "", role: "" });
    expect(Object.keys(e)).toEqual(["role", "country"]);
  });
});

describe("optional phone or WhatsApp number", () => {
  it("is never required: an empty or blank phone sends the form", () => {
    expect(validateDemoRequest({ ...valid, phone: "" })).toEqual({});
    expect(validateDemoRequest({ ...valid, phone: "   " })).toEqual({});
  });

  it("accepts common ways of writing a number: digits, spaces, +, - and brackets, 6 to 20 characters", () => {
    for (const phone of ["+91 98470 12345", "(0484) 255-0100", "+46-8-123 456 78", "123456", "+1 (555) 010-0199", "1".repeat(20), " 98470 12345 "]) {
      expect(validPhone(phone), phone).toBe(true);
      expect(validateDemoRequest({ ...valid, phone }), phone).toEqual({});
    }
  });

  it("refuses letters and other signs, fewer than 6 or more than 20 characters, and numbers with no digit", () => {
    for (const phone of ["12345", "1".repeat(21), "call me", "+91 98470 12345 ext 2", "98470.12345", "+46/8/123", "------", "( ) ( )"]) {
      expect(validPhone(phone), phone).toBe(false);
      expect(validateDemoRequest({ ...valid, phone }), phone).toEqual({ phone: PHONE_INVALID });
    }
  });

  it("puts its error in form order, after country and before the startups-per-year choice", () => {
    const e = validateDemoRequest({ ...valid, country: "", phone: "x", volume: "lots", consent: false });
    expect(Object.keys(e)).toEqual(["country", "phone", "volume", "consent"]);
  });

  it("is sent with the demo request", async () => {
    const f = fakeFetch(200, '{"ok":true}');
    await submitDemoRequest({ ...valid, phone: "+91 98470 12345" }, extras, f);
    expect(JSON.parse(f.calls[0]!.init.body as string).phone).toBe("+91 98470 12345");
  });

  it("is never sent with the footer question", async () => {
    const f = fakeFetch(200, '{"ok":true}');
    await submitFooterQuestion({ fullName: "", workEmail: "person@example.org", message: "A question", consent: true }, extras, f);
    expect(JSON.parse(f.calls[0]!.init.body as string)).not.toHaveProperty("phone");
  });
});

describe("leadEndpoint", () => {
  it("is the lead function on the project from VITE_SUPABASE_URL", () => {
    expect(leadEndpoint({ VITE_SUPABASE_URL: "https://abc.supabase.co/", VITE_SUPABASE_PUBLISHABLE_KEY: "k" })).toBe(
      "https://abc.supabase.co/functions/v1/lead",
    );
    expect(leadHost({ VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_PUBLISHABLE_KEY: "k" })).toBe("127.0.0.1:54321");
  });
  it("fails clearly when the project is not configured", () => {
    expect(() => leadEndpoint({})).toThrow(/VITE_SUPABASE_URL/);
  });
});

describe("submitDemoRequest", () => {
  it("posts the request, the honeypot value, language, UTM data and the Turnstile token to the lead function", async () => {
    const f = fakeFetch(200, '{"ok":true}');
    expect(await submitDemoRequest(valid, extras, f)).toEqual({ ok: true });
    expect(f.calls[0]!.url).toBe("https://test-project.supabase.co/functions/v1/lead");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({
      kind: "demo",
      ...valid,
      website: "",
      language: "en-GB",
      utm: { utm_source: "newsletter" },
      turnstileToken: "token-from-widget",
    });
  });

  it("reports a refused spam check (403) as a plain failure, so the form offers to try again", async () => {
    expect(await submitDemoRequest(valid, { ...extras, turnstileToken: "" }, fakeFetch(403))).toEqual({ ok: false });
  });
  it("passes the server's field errors back to the form", async () => {
    const f = fakeFetch(400, '{"errors":{"workEmail":"Check the address: did you mean a@gmail.com?"}}');
    expect(await submitDemoRequest(valid, extras, f)).toEqual({
      ok: false,
      errors: { workEmail: "Check the address: did you mean a@gmail.com?" },
    });
  });
  it("reports a plain failure for rate limits, server errors and network errors", async () => {
    expect(await submitDemoRequest(valid, extras, fakeFetch(429))).toEqual({ ok: false });
    expect(await submitDemoRequest(valid, extras, fakeFetch(500))).toEqual({ ok: false });
    expect(
      await submitDemoRequest(valid, extras, async () => {
        throw new Error("offline");
      }),
    ).toEqual({ ok: false });
  });
});

describe("failureMessage", () => {
  it("names the contact address when one is configured", () => {
    expect(failureMessage("hello@example.org")).toEqual({
      text: "Something went wrong and your request was not sent. Please try again, or email us at",
      email: "hello@example.org",
    });
  });
  it("does not point at an address that is not set", () => {
    expect(failureMessage(null)).toEqual({
      text: "Something went wrong and your request was not sent. Please try again in a few minutes.",
      email: null,
    });
  });
});

describe("utmFrom", () => {
  it("keeps only utm_* parameters", () => {
    expect(utmFrom("?utm_source=newsletter&utm_campaign=launch&ref=x&utm_medium=")).toEqual({
      utm_source: "newsletter",
      utm_campaign: "launch",
    });
  });
});

describe("submitDemoRequest after the sender was shared with the footer form", () => {
  it("sends exactly the same body as before, field for field and in the same order", async () => {
    const f = fakeFetch(200, '{"ok":true}');
    await submitDemoRequest(valid, extras, f);
    expect(f.calls[0]!.init.body).toBe(
      JSON.stringify({ kind: "demo", ...valid, website: "", language: "en-GB", utm: { utm_source: "newsletter" }, turnstileToken: "token-from-widget" }),
    );
  });
});

describe("footer question", () => {
  const question = { fullName: "", workEmail: "person@example.org", message: "Does PAVE work for university programs?", consent: true };

  it("needs an email, a question and consent; the name is optional", () => {
    expect(validateFooterQuestion(question)).toEqual({});
    expect(validateFooterQuestion({ fullName: "", workEmail: "nope", message: " ", consent: false })).toEqual({
      workEmail: "Please enter your email.",
      message: "This field is required.",
      consent: "This field is required.",
    });
  });

  it("refuses an overlong question or name", () => {
    expect(validateFooterQuestion({ ...question, message: "x".repeat(FOOTER_MESSAGE_MAX + 1) })).toEqual({ message: "Please shorten this." });
    expect(validateFooterQuestion({ ...question, fullName: "x".repeat(201) })).toEqual({ fullName: "Please shorten this." });
    expect(FOOTER_MESSAGE_MAX).toBeLessThanOrEqual(5000);
  });

  it("posts a footer lead with only its own fields, the honeypot, language, UTM data and the token", async () => {
    const f = fakeFetch(200, '{"ok":true}');
    expect(await submitFooterQuestion(question, extras, f)).toEqual({ ok: true });
    expect(f.calls[0]!.url).toBe("https://test-project.supabase.co/functions/v1/lead");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({
      kind: "footer",
      fullName: "",
      workEmail: "person@example.org",
      message: "Does PAVE work for university programs?",
      consent: true,
      website: "",
      language: "en-GB",
      utm: { utm_source: "newsletter" },
      turnstileToken: "token-from-widget",
    });
  });

  it("reports refusals and failures like the demo form", async () => {
    expect(await submitFooterQuestion(question, extras, fakeFetch(403))).toEqual({ ok: false });
    expect(await submitFooterQuestion(question, extras, fakeFetch(400, '{"errors":{"workEmail":"Check the address."}}'))).toEqual({
      ok: false,
      errors: { workEmail: "Check the address." },
    });
  });
});
