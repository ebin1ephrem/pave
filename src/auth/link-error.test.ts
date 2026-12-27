import { describe, expect, it } from "vitest";
import { hasAuthLinkError, LINK_EXPIRED, withoutAuthError } from "./link-error";

const EXPIRED_HASH = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";

describe("sign-in link errors", () => {
  it("finds the error in the hash or the query", () => {
    expect(hasAuthLinkError(EXPIRED_HASH, "")).toBe(true);
    expect(hasAuthLinkError("", "?error=access_denied&error_code=otp_expired")).toBe(true);
    expect(hasAuthLinkError("", "?error_code=otp_expired")).toBe(true);
  });
  it("ignores an ordinary address", () => {
    expect(hasAuthLinkError("", "")).toBe(false);
    expect(hasAuthLinkError("#top", "?next=%2Ffounder")).toBe(false);
  });
  it("takes the error out of the address and keeps everything else", () => {
    expect(withoutAuthError(EXPIRED_HASH, "")).toEqual({ hash: "", search: "" });
    expect(withoutAuthError("", "?error=access_denied&error_code=otp_expired&error_description=x&next=a")).toEqual({ hash: "", search: "?next=a" });
    expect(withoutAuthError("#top", "?next=a")).toEqual({ hash: "#top", search: "?next=a" });
  });
  it("says it in our words, not the auth server's", () => {
    expect(LINK_EXPIRED).toBe("That link has expired or was already used. Enter your email for a new one.");
  });
});
