import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FOOTER } from "@/site/components/site-layout";
import {
  PRIVACY_THANK_YOU,
  REQUEST_TYPE_LABEL,
  REQUEST_TYPES,
  submitPrivacyRequest,
  validatePrivacyRequest,
  type PrivacyRequest,
} from "./privacy-request";

const request: PrivacyRequest = { fullName: "Sample Person", workEmail: "person@example.org", requestType: "download", details: "" };
const extras = { honeypot: "", language: "en-GB", utm: { utm_source: "newsletter" }, turnstileToken: "token-1" };
const answer = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("the privacy request form's data", () => {
  it("offers exactly the five request types the database accepts", () => {
    expect([...REQUEST_TYPES]).toEqual(["access", "correct", "download", "delete", "withdraw_consent"]);
    for (const t of REQUEST_TYPES) expect(REQUEST_TYPE_LABEL[t]).toBeTruthy();
  });

  it("needs an email and a request type; name and details are optional, details up to 5,000 characters", () => {
    expect(validatePrivacyRequest(request)).toEqual({});
    expect(validatePrivacyRequest({ ...request, fullName: "", details: "x".repeat(5000) })).toEqual({});
    expect(Object.keys(validatePrivacyRequest({ fullName: "", workEmail: "", requestType: "", details: "x".repeat(5001) }))).toEqual([
      "workEmail",
      "requestType",
      "details",
    ]);
  });

  it("sends a privacy_request lead with the four fields, the token and no campaign tags or consent", async () => {
    const fetchFn = answer(200, { ok: true });
    expect(await submitPrivacyRequest(request, extras, fetchFn)).toEqual({ ok: true });
    const body = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ kind: "privacy_request", fullName: "Sample Person", workEmail: "person@example.org", requestType: "download", details: "" });
    expect(body.utm).toEqual({});
    expect(body).not.toHaveProperty("consent");
    expect(body.turnstileToken ?? body["cf-turnstile-response"] ?? JSON.stringify(body)).toContain("token-1");
  });

  it("passes the server's field errors back to the form, and treats anything else as a plain failure", async () => {
    expect(await submitPrivacyRequest(request, extras, answer(400, { errors: { requestType: "Please choose what you are asking for." } }))).toEqual({
      ok: false,
      errors: { requestType: "Please choose what you are asking for." },
    });
    expect(await submitPrivacyRequest(request, extras, answer(403, { error: "refused" }))).toEqual({ ok: false });
    expect(await submitPrivacyRequest(request, extras, vi.fn(async () => Promise.reject(new Error("offline"))))).toEqual({ ok: false });
  });

  it("thanks the requester with the agreed line", () => {
    expect(PRIVACY_THANK_YOU).toBe("Thank you. We have your request and will reply by email within 14 days.");
  });
});

describe("links to the privacy request form", () => {
  it("is in the footer, next to the Privacy Policy", () => {
    const links = FOOTER.flatMap((c) => c.links);
    expect(links).toContainEqual({ to: "/privacy-request", label: "Privacy request" });
  });

  it("is not in the sitemap: the page is noindex", () => {
    expect(readFileSync("public/sitemap.xml", "utf8")).not.toContain("privacy-request");
  });
});
