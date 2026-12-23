import { describe, expect, it } from "vitest";
import type { FounderInvite } from "./api";
import { INVITE_LABEL, inviteBadgeStatus } from "./founder-invites";

const invite = (status: FounderInvite["status"]): FounderInvite => ({ startupId: "s", userId: "u", email: null, status, detail: null });

describe("inviteBadgeStatus", () => {
  it("shows no badge at all when the statuses failed to load, never a guessed Not invited", () => {
    expect(inviteBadgeStatus(undefined, true)).toBeNull();
    expect(inviteBadgeStatus(invite("sent"), true)).toBeNull();
  });
  it("shows Not invited only when the statuses loaded and there is no invitation", () => {
    expect(INVITE_LABEL[inviteBadgeStatus(undefined, false)!]).toBe("Not invited");
    expect(INVITE_LABEL[inviteBadgeStatus(invite(null), false)!]).toBe("Not invited");
    expect(INVITE_LABEL[inviteBadgeStatus(invite("held"), false)!]).toBe("Held");
  });
});
