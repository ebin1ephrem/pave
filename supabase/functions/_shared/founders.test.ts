import { describe, expect, it } from "vitest";
import { FOUNDER_LIMIT_MESSAGE, founderLimitError, isSharedMailbox, MAX_FOUNDERS_PER_STARTUP, SHARED_MAILBOX_NAMES } from "./founders";

describe("isSharedMailbox", () => {
  it("flags every listed shared name", () => {
    for (const name of SHARED_MAILBOX_NAMES) expect(isSharedMailbox(`${name}@startup.io`)).toBe(true);
    expect(SHARED_MAILBOX_NAMES).toEqual(["info", "team", "hello", "contact", "admin", "office", "support", "sales", "mail", "hr"]);
  });
  it("ignores case, spaces and a +tag", () => {
    expect(isSharedMailbox(" Info@Startup.io")).toBe(true);
    expect(isSharedMailbox("team+founders@startup.io")).toBe(true);
  });
  it("does not flag personal addresses that only contain a shared word", () => {
    for (const email of ["priya@startup.io", "information@startup.io", "hr.lead@startup.io", "mailroom@startup.io", "teamlead@startup.io", "anna.info@startup.io"]) {
      expect(isSharedMailbox(email)).toBe(false);
    }
  });
  it("does not flag text without a local part", () => {
    expect(isSharedMailbox("@startup.io")).toBe(false);
    expect(isSharedMailbox("info")).toBe(false);
  });
});

describe("founderLimitError", () => {
  it("allows up to five founders", () => {
    expect(MAX_FOUNDERS_PER_STARTUP).toBe(5);
    for (let n = 0; n < 5; n++) expect(founderLimitError(n)).toBeNull();
  });
  it("refuses the sixth", () => {
    expect(founderLimitError(5)).toBe(FOUNDER_LIMIT_MESSAGE);
    expect(founderLimitError(6)).toBe(FOUNDER_LIMIT_MESSAGE);
  });
});
