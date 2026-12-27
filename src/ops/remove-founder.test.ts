import { describe, expect, it } from "vitest";
import { canRemoveFounders, founderLabel, founderPlaces, removeBlockedReason, removeConfirmText, removeResultText } from "./remove-founder";

const priya = { name: "Priya", email: "priya@example.org" };

describe("remove founder", () => {
  it("is offered to program managers and customer admins only, never in a preview", () => {
    expect(canRemoveFounders({ role: "manager", preview: false })).toBe(true);
    expect(canRemoveFounders({ role: "customer_admin", preview: false })).toBe(true);
    expect(canRemoveFounders({ role: "founder", preview: false })).toBe(false);
    expect(canRemoveFounders({ role: "merstra_admin", preview: false })).toBe(false);
    expect(canRemoveFounders({ role: "manager", preview: true })).toBe(false);
    expect(canRemoveFounders({ role: null, preview: false })).toBe(false);
    expect(canRemoveFounders(null)).toBe(false);
  });

  it("is off, with a reason, for the only founder", () => {
    expect(removeBlockedReason(1)).toBe("The only founder cannot be removed. Invite another founder first.");
    expect(removeBlockedReason(0)).not.toBeNull();
    expect(removeBlockedReason(2)).toBeNull();
  });

  it("shows the places used and free under the 5-founder cap", () => {
    expect(founderPlaces(5)).toBe("5 of 5 founder places used, none free.");
    expect(founderPlaces(4)).toBe("4 of 5 founder places used, 1 free.");
    expect(founderPlaces(1)).toBe("1 of 5 founder places used, 4 free.");
  });

  it("names the person and says what happens", () => {
    const text = removeConfirmText(priya, "Startup A");
    expect(text).toContain("Remove Priya from Startup A?");
    expect(text).toContain("this startup only");
    expect(text).toContain("stay with the startup");
    expect(text).toContain("invite them again");
    expect(founderLabel({ name: " ", email: "a@example.org" })).toBe("a@example.org");
    expect(founderLabel({ name: "", email: null })).toBe("this founder");
  });

  it("reports the result with the freed place", () => {
    expect(removeResultText(priya, 4)).toBe("Priya was removed. 4 of 5 founder places used, 1 free.");
  });
});
