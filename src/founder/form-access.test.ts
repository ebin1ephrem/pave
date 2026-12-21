import { describe, expect, it } from "vitest";
import { ADMIN_READ_ONLY, ADMIN_SUBMITTED, formAccess } from "./form-access";

const founder = { asManager: false, adminView: false };
const manager = { asManager: true, adminView: false };
const admin = { asManager: true, adminView: true };

describe("who can change the assessment form", () => {
  it("shows a Merstra admin a checkpoint that is not submitted read-only, saying they can read but not edit", () => {
    for (const windowOpen of [true, false]) {
      const a = formAccess({ ...admin, submitted: false, windowOpen });
      expect(a.locked).toBe(true);
      expect(a.badge).toBe("Read only");
      expect(a.description).toBe(ADMIN_READ_ONLY);
      expect(a.description).toContain("can read these answers but not edit them");
      expect(a.canComment).toBe(false);
    }
  });

  it("tells a Merstra admin on a submitted checkpoint that a program manager can reopen it, not to use the Startups page", () => {
    const a = formAccess({ ...admin, submitted: true, windowOpen: true });
    expect(a.locked).toBe(true);
    expect(a.badge).toBe("Submitted");
    expect(a.description).toBe(ADMIN_SUBMITTED);
    expect(a.description).toContain("A program manager can reopen it.");
    expect(a.description).not.toMatch(/Startups page|Checkpoints page/);
  });

  it("leaves managers and founders as they were", () => {
    expect(formAccess({ ...manager, submitted: false, windowOpen: false })).toMatchObject({ locked: false, badge: null, canComment: true });
    expect(formAccess({ ...manager, submitted: true, windowOpen: true }).description).toContain("Reopen it from the Startups page");
    expect(formAccess({ ...founder, submitted: false, windowOpen: true })).toMatchObject({ locked: false, badge: null, canComment: true });
    expect(formAccess({ ...founder, submitted: false, windowOpen: false })).toMatchObject({ locked: true, badge: "Closed" });
    expect(formAccess({ ...founder, submitted: true, windowOpen: true }).description).toContain("Only your program manager can reopen it.");
  });
});
