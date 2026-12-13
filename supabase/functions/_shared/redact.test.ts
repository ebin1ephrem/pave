import { describe, expect, it } from "vitest";
import { maskEmail, redactEmails } from "./redact";

describe("maskEmail", () => {
  it("keeps the first letter and the domain only", () => {
    expect(maskEmail("asha.rao@example.org")).toBe("a***@example.org");
    expect(maskEmail(" x@example.org ")).toBe("x***@example.org");
  });
  it("hides anything that is not an address", () => {
    expect(maskEmail("")).toBe("***");
    expect(maskEmail(null)).toBe("***");
    expect(maskEmail("@example.org")).toBe("***");
    expect(maskEmail("no-at-sign")).toBe("***");
  });
});

describe("redactEmails", () => {
  it("masks every address in a message and leaves the rest", () => {
    expect(redactEmails('{"message":"to asha.rao@example.org and b@example.net is invalid"}')).toBe(
      '{"message":"to a***@example.org and b***@example.net is invalid"}',
    );
  });
});
