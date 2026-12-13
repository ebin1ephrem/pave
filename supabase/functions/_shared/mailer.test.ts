import { describe, expect, it } from "vitest";
import { NO_PROVIDER, NO_SENDER, parseSender, providerOf, sendMail } from "./mailer";

const mail = { to: "visitor@example.org", subject: "Hello", text: "Body", replyTo: "reply@example.org" };

function fakeFetch(status = 200, body = "{}") {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  };
  return Object.assign(fn, { calls });
}

describe("providerOf", () => {
  it("prefers Brevo, then Resend, else none", () => {
    expect(providerOf({ BREVO_API_KEY: "b", RESEND_API_KEY: "r" })).toBe("brevo");
    expect(providerOf({ RESEND_API_KEY: "r" })).toBe("resend");
    expect(providerOf({ BREVO_API_KEY: "  " })).toBeNull();
    expect(providerOf({})).toBeNull();
  });
});

describe("parseSender", () => {
  it("reads a name and address or a bare address", () => {
    expect(parseSender("PAVE <team@example.org>")).toEqual({ name: "PAVE", email: "team@example.org" });
    expect(parseSender('"PAVE by Merstra" <team@example.org>')).toEqual({ name: "PAVE by Merstra", email: "team@example.org" });
    expect(parseSender("team@example.org")).toEqual({ email: "team@example.org" });
  });
});

describe("sendMail", () => {
  it("skips with the explanatory message when no provider is set", async () => {
    const f = fakeFetch();
    expect(await sendMail(mail, { EMAIL_FROM: "team@example.org" }, f)).toEqual({ status: "skipped", detail: NO_PROVIDER, provider: null });
    expect(f.calls).toHaveLength(0);
  });
  it("skips when a provider is set but EMAIL_FROM is not", async () => {
    const f = fakeFetch();
    expect(await sendMail(mail, { BREVO_API_KEY: "test-key" }, f)).toMatchObject({ status: "skipped", detail: NO_SENDER });
    expect(f.calls).toHaveLength(0);
  });
  it("sends through Brevo's transactional API", async () => {
    const f = fakeFetch(201, '{"messageId":"m1"}');
    const r = await sendMail(mail, { BREVO_API_KEY: "test-key", RESEND_API_KEY: "other", EMAIL_FROM: "PAVE <team@example.org>" }, f);
    expect(r).toMatchObject({ status: "sent", provider: "brevo" });
    expect(f.calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((f.calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("test-key");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({
      sender: { name: "PAVE", email: "team@example.org" },
      to: [{ email: "visitor@example.org" }],
      subject: "Hello",
      textContent: "Body",
      replyTo: { email: "reply@example.org" },
    });
  });
  it("sends through Resend when only its key is set", async () => {
    const f = fakeFetch(200);
    const r = await sendMail({ ...mail, replyTo: undefined }, { RESEND_API_KEY: "test-key", EMAIL_FROM: "team@example.org" }, f);
    expect(r).toMatchObject({ status: "sent", provider: "resend" });
    expect(f.calls[0]!.url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ from: "team@example.org", to: ["visitor@example.org"], subject: "Hello", text: "Body" });
  });
  it("reports a provider error without the recipient's full address", async () => {
    const f = fakeFetch(400, '{"message":"visitor@example.org is blocked"}');
    const r = await sendMail(mail, { BREVO_API_KEY: "test-key", EMAIL_FROM: "team@example.org" }, f);
    expect(r.status).toBe("failed");
    expect(r.detail).toContain("400");
    expect(r.detail).not.toContain("visitor@example.org");
    expect(r.detail).toContain("v***@example.org");
  });
  it("never throws when the provider cannot be reached", async () => {
    const r = await sendMail(mail, { RESEND_API_KEY: "test-key", EMAIL_FROM: "team@example.org" }, async () => {
      throw new Error("network down");
    });
    expect(r).toMatchObject({ status: "failed", provider: "resend" });
  });
});
