import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_REQUEST } from "@/content/consent";
import { REQUEST_TYPE_LABEL, REQUEST_TYPES } from "@/site/privacy-request";
import Legal from "./legal";
import PrivacyRequestPage, { PrivacyRequestSent } from "./privacy-request";

const render = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

afterEach(() => vi.unstubAllEnvs());

describe("/privacy-request", () => {
  it("asks for email, an optional name, the request type and optional details", () => {
    const html = render(<PrivacyRequestPage />);
    expect(html).toContain('aria-label="Privacy request"');
    expect(html).toContain('id="privacy-workEmail"');
    expect(html).toContain("Name (optional)");
    expect(html).toContain('id="privacy-requestType"');
    for (const t of REQUEST_TYPES) expect(html).toContain(`<option value="${t}">${REQUEST_TYPE_LABEL[t]}</option>`);
    expect(html).toContain("Details (optional)");
    expect(html).toContain('maxLength="5000"');
  });

  it("has no consent box and asks for nothing else (no ID documents, no file upload)", () => {
    const html = render(<PrivacyRequestPage />);
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('type="file"');
    // email, name, the hidden honeypot; the type select and the details box.
    expect(html.match(/<input/g)).toHaveLength(3);
  });

  it("shows the notice line from the content file, linking the Privacy Policy", () => {
    const html = render(<PrivacyRequestPage />);
    expect(html).toContain(PRIVACY_REQUEST.noticeBefore);
    expect(html).toMatch(new RegExp(`<a [^>]*href="/privacy"[^>]*>${PRIVACY_REQUEST.noticeLink}</a>`));
  });

  it("shows the notice plainly, with no pending marker in development or production", () => {
    vi.stubEnv("DEV", true);
    expect(render(<PrivacyRequestPage />)).not.toContain("data-pending");
    vi.stubEnv("DEV", false);
    expect(render(<PrivacyRequestPage />)).not.toContain("data-pending");
  });

  it("promises the reply time the Privacy Policy gives: within 14 days", () => {
    expect(render(<PrivacyRequestPage />)).toContain("We reply by email within 14 days.");
  });

  it("runs the spam check with the privacy_request action when a site key is set", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
    expect(render(<PrivacyRequestPage />)).toContain('data-turnstile="privacy_request"');
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(render(<PrivacyRequestPage />)).not.toContain("data-turnstile");
  });

  it("thanks the requester once sent", () => {
    const html = render(<PrivacyRequestSent />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Thank you. We have your request and will reply by email within 14 days.");
  });
});

describe("the Privacy Policy page", () => {
  it("links to the privacy request form, as do the Terms (section 4, delete requests)", () => {
    expect(render(<Legal kind="privacy" />)).toContain('href="/privacy-request"');
    expect(render(<Legal kind="terms" />)).toContain('href="/privacy-request"');
  });
});
