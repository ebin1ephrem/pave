import { describe, expect, it } from "vitest";
import { describeEmails } from "./api";

describe("describeEmails", () => {
  it("says plainly when mail was not sent", () => {
    expect(describeEmails([{ to_email: "a@example.org", status: "skipped", detail: null }])).toBe(
      "1 not sent because no email provider is set up.",
    );
    expect(describeEmails([{ to_email: "a@example.org", status: "skipped", detail: "Reserved test address; nothing was sent" }])).toBe(
      "1 not sent because the address is a reserved test address.",
    );
    expect(describeEmails([])).toBe("No one to email.");
  });
});
