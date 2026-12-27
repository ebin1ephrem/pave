import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PHONE_HINT } from "@/site/demo-request";
import Demo from "./demo";

const html = renderToStaticMarkup(
  <MemoryRouter initialEntries={["/demo"]}>
    <Demo />
  </MemoryRouter>,
);

/** The form's label texts, in order. */
const labels = [...html.matchAll(/<label[^>]*for="demo-([^"]+)"[^>]*>([^<]*)<\/label>/g)].map((m) => [m[1], m[2]]);

describe("/demo form", () => {
  it("asks for the incubator or organisation name, still required", () => {
    expect(labels).toContainEqual(["organisation", "Incubator or organisation name *"]);
    expect(html).not.toMatch(/>Organisation \*</);
  });

  it("keeps full name and work email as they were", () => {
    expect(labels.slice(0, 2)).toEqual([
      ["fullName", "Full name *"],
      ["workEmail", "Work email *"],
    ]);
  });

  it("offers an optional phone or WhatsApp field, marked optional, with its helper text", () => {
    expect(labels).toContainEqual(["phone", "Phone or WhatsApp number (optional)"]);
    expect(html).toContain(`<p id="demo-phone-hint" class="mt-1.5 text-[12.5px] text-muted">${PHONE_HINT}</p>`);
    expect(PHONE_HINT).toBe("Only if you prefer a call or WhatsApp. Email is enough. We keep it for 12 months.");
    const input = html.match(/<input[^>]*id="demo-phone"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="tel"');
    expect(input).toContain('autoComplete="tel"');
    expect(input).toContain('aria-describedby="demo-phone-hint"');
    expect(input).not.toMatch(/\brequired\b|aria-required/);
    expect(input).not.toContain("maxLength");
  });

  it("places the phone after country and before the optional choices", () => {
    expect(labels.map(([id]) => id)).toEqual(["fullName", "workEmail", "organisation", "role", "orgType", "country", "phone", "volume", "message", "website"]);
  });

  it("has eleven controls: ten for people (consent included) and the hidden honeypot", () => {
    // Inputs: name, email, organisation, role, country, phone, honeypot, consent. Selects: type, volume. Textarea: message.
    expect(html.match(/<input/g)).toHaveLength(8);
    expect(html.match(/<select/g)).toHaveLength(2);
    expect(html.match(/<textarea/g)).toHaveLength(1);
  });
});
