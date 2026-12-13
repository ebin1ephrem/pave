import { describe, expect, it } from "vitest";
import { checkEmail, DOMAIN_TYPOS, isReservedAddress } from "./email-check";

describe("isReservedAddress", () => {
  it("matches every reserved test domain", () => {
    for (const e of ["a@example.org", "a@EXAMPLE.com", "a@example.net", "a@x.test", "a@x.example", "a@x.invalid", "a@x.localhost", "a@sub.x.test"]) {
      expect(isReservedAddress(e), e).toBe(true);
    }
  });
  it("leaves real domains alone, including ones that only look similar", () => {
    for (const e of ["a@example.co", "a@myexample.org", "a@example.org.uk", "a@testing.com", "a@test.com", "a+x@merstra.com"]) {
      expect(isReservedAddress(e), e).toBe(false);
    }
  });
  it("is passed by checkEmail, so the address is skipped rather than refused", () => {
    expect(checkEmail("founder01@example.org")).toEqual({ ok: true, email: "founder01@example.org" });
  });
});

describe("checkEmail: format", () => {
  it("accepts ordinary addresses and normalises them", () => {
    expect(checkEmail("  Asha.Rao@Example.org ")).toEqual({ ok: true, email: "asha.rao@example.org" });
    expect(checkEmail("first+tag@sub.example.co.in")).toEqual({ ok: true, email: "first+tag@sub.example.co.in" });
    expect(checkEmail("o'neil@example.ie")).toMatchObject({ ok: true });
  });
  it("refuses malformed addresses", () => {
    for (const bad of [
      "", "   ", undefined, null, 42, "plain", "@example.org", "a@", "a@@example.org", "a@b@example.org",
      "a b@example.org", "a@exa mple.org", "a@example", "a@example.c", "a@example.123", "a@-example.org",
      "a@example-.org", "a@example..org", ".a@example.org", "a.@example.org", "a..b@example.org", "<a>@example.org",
    ]) {
      expect(checkEmail(bad)).toMatchObject({ ok: false, error: "Enter a valid email address." });
    }
  });
  it("enforces length limits", () => {
    expect(checkEmail(`${"a".repeat(64)}@example.org`)).toMatchObject({ ok: true });
    expect(checkEmail(`${"a".repeat(65)}@example.org`)).toMatchObject({ ok: false });
    const label = "d".repeat(63);
    expect(checkEmail(`a@${label}.${label}.${label}.dddd.org`)).toMatchObject({ ok: true }); // 202 characters
    expect(checkEmail(`a@${label}.${label}.${label}.${label}.org`)).toMatchObject({ ok: false }); // 263 characters
    expect(checkEmail(`a@${"d".repeat(64)}.org`)).toMatchObject({ ok: false }); // label over 63
  });
});

describe("checkEmail: disposable domains", () => {
  it("blocks known throwaway domains and their subdomains", () => {
    for (const e of ["x@mailinator.com", "x@yopmail.com", "x@guerrillamail.com", "x@10minutemail.com", "x@eu.mailinator.com"]) {
      expect(checkEmail(e)).toMatchObject({ ok: false, error: expect.stringMatching(/disposable/) });
    }
  });
  it("does not block domains that only end with the same letters", () => {
    expect(checkEmail("x@notmailinator.com")).toMatchObject({ ok: true });
  });
});

describe("checkEmail: typo hints", () => {
  it("suggests the intended provider", () => {
    expect(checkEmail("asha@gmial.com")).toEqual({
      ok: false,
      error: "Check the address: did you mean asha@gmail.com?",
      suggestion: "asha@gmail.com",
    });
    expect(checkEmail("asha@hotmial.com")).toMatchObject({ suggestion: "asha@hotmail.com" });
    expect(checkEmail("asha@yaho.com")).toMatchObject({ suggestion: "asha@yahoo.com" });
    expect(checkEmail("asha@outlok.com")).toMatchObject({ suggestion: "asha@outlook.com" });
  });
  it("suggests a fix for every listed typo", () => {
    for (const [typo, fix] of Object.entries(DOMAIN_TYPOS)) {
      expect(checkEmail(`a@${typo}`)).toMatchObject({ ok: false, suggestion: `a@${fix}` });
    }
  });
  it("fixes misspelt top-level domains for any provider", () => {
    expect(checkEmail("a@merstra.con")).toMatchObject({ suggestion: "a@merstra.com" });
    expect(checkEmail("a@example.cmo")).toMatchObject({ suggestion: "a@example.com" });
  });
  it("leaves correct providers alone", () => {
    for (const e of ["a@gmail.com", "a@hotmail.com", "a@yahoo.com", "a@outlook.com", "a@company.co"]) {
      expect(checkEmail(e)).toMatchObject({ ok: true });
    }
  });
});
