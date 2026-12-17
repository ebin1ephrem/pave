import { describe, expect, it, vi } from "vitest";
import { MAX_TOKEN_LENGTH, SITEVERIFY_URL, tokenFrom, turnstileVerifier } from "./turnstile";

const SECRET = "test-secret-not-real";
const reply = (body: unknown, status = 200) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));

describe("turnstileVerifier", () => {
  it("accepts a token Cloudflare confirms, posting secret, token and IP to siteverify", async () => {
    const fetchFn = reply({ success: true, "error-codes": [] });
    expect(await turnstileVerifier(SECRET, fetchFn)("good-token", "203.0.113.7")).toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(SITEVERIFY_URL);
    expect(init.method).toBe("POST");
    const form = init.body as URLSearchParams;
    expect(form.get("secret")).toBe(SECRET);
    expect(form.get("response")).toBe("good-token");
    expect(form.get("remoteip")).toBe("203.0.113.7");
  });

  it("passes on the action Cloudflare reports for the token, so the caller can match it to the form", async () => {
    expect(await turnstileVerifier(SECRET, reply({ success: true, action: "footer" }))("good-token", null)).toEqual({ ok: true, action: "footer" });
    expect(await turnstileVerifier(SECRET, reply({ success: true, action: 42 }))("good-token", null)).toEqual({ ok: true });
  });

  it("leaves remoteip out when the IP is not known", async () => {
    const fetchFn = reply({ success: true });
    await turnstileVerifier(SECRET, fetchFn)("good-token", "unknown");
    expect((fetchFn.mock.calls[0][1].body as URLSearchParams).has("remoteip")).toBe(false);
  });

  it("refuses a missing token without calling Cloudflare", async () => {
    const fetchFn = reply({ success: true });
    expect(await turnstileVerifier(SECRET, fetchFn)("  ", "203.0.113.7")).toEqual({ ok: false, reason: "missing" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses an overlong token without calling Cloudflare", async () => {
    const fetchFn = reply({ success: true });
    expect(await turnstileVerifier(SECRET, fetchFn)("x".repeat(MAX_TOKEN_LENGTH + 1), null)).toMatchObject({ ok: false, reason: "invalid" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses an invalid token", async () => {
    const v = await turnstileVerifier(SECRET, reply({ success: false, "error-codes": ["invalid-input-response"] }))("bad", null);
    expect(v).toEqual({ ok: false, reason: "invalid", codes: ["invalid-input-response"] });
  });

  it("refuses an expired or already used token", async () => {
    const v = await turnstileVerifier(SECRET, reply({ success: false, "error-codes": ["timeout-or-duplicate"] }))("old", null);
    expect(v).toMatchObject({ ok: false, reason: "expired" });
  });

  it("fails closed when the secret is not set, without calling Cloudflare", async () => {
    for (const secret of [undefined, null, "", "   "]) {
      const fetchFn = reply({ success: true });
      expect(await turnstileVerifier(secret, fetchFn)("good-token", null)).toEqual({ ok: false, reason: "not_configured" });
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });

  it("reports a secret Cloudflare rejects as a configuration problem", async () => {
    const v = await turnstileVerifier(SECRET, reply({ success: false, "error-codes": ["invalid-input-secret"] }))("t", null);
    expect(v).toMatchObject({ ok: false, reason: "not_configured" });
  });

  it("fails closed when Cloudflare cannot be reached or answers badly", async () => {
    const down = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await turnstileVerifier(SECRET, down)("t", null)).toEqual({ ok: false, reason: "unavailable" });
    expect(await turnstileVerifier(SECRET, reply({}, 500))("t", null)).toMatchObject({ ok: false, reason: "unavailable" });
    const notJson = vi.fn(async () => new Response("<html>", { status: 200 }));
    expect(await turnstileVerifier(SECRET, notJson)("t", null)).toEqual({ ok: false, reason: "unavailable" });
    expect(await turnstileVerifier(SECRET, reply({ success: "true" }))("t", null)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("never puts the token or the secret in its verdict", async () => {
    const v = await turnstileVerifier(SECRET, reply({ success: false, "error-codes": ["invalid-input-response"] }))("secret-token-value", null);
    expect(JSON.stringify(v)).not.toContain("secret-token-value");
    expect(JSON.stringify(v)).not.toContain(SECRET);
  });
});

describe("tokenFrom", () => {
  it("reads only a string token", () => {
    expect(tokenFrom({ turnstileToken: "abc" })).toBe("abc");
    expect(tokenFrom({ turnstileToken: 42 })).toBe("");
    expect(tokenFrom(null)).toBe("");
    expect(tokenFrom("x")).toBe("");
  });
});
