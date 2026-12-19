import { describe, expect, it } from "vitest";
import { makeUnsubscribeToken, unsubscribeLink, UNSUBSCRIBE_PURPOSE, verifyUnsubscribeToken } from "./unsubscribe-token";

const SECRET = "test-secret-not-real";
const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("unsubscribe tokens", () => {
  it("a valid token gives back the user id it was made for", async () => {
    const token = await makeUnsubscribeToken(USER, SECRET);
    expect(token.startsWith(`${USER}.`)).toBe(true);
    expect(await verifyUnsubscribeToken(token, SECRET)).toBe(USER);
  });

  it("is the same token every time for the same person, so nothing needs storing", async () => {
    expect(await makeUnsubscribeToken(USER, SECRET)).toBe(await makeUnsubscribeToken(USER, SECRET));
  });

  it("refuses a tampered token: another user id, a changed signature, or another secret", async () => {
    const token = await makeUnsubscribeToken(USER, SECRET);
    const [, sig] = token.split(".");
    const other = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
    expect(await verifyUnsubscribeToken(`${other}.${sig}`, SECRET)).toBeNull();
    const flipped = sig!.slice(0, -1) + (sig!.endsWith("A") ? "B" : "A");
    expect(await verifyUnsubscribeToken(`${USER}.${flipped}`, SECRET)).toBeNull();
    expect(await verifyUnsubscribeToken(token, "another-secret")).toBeNull();
  });

  it("refuses a token made for another purpose", async () => {
    const wrong = await makeUnsubscribeToken(USER, SECRET, "sign_in");
    expect(await verifyUnsubscribeToken(wrong, SECRET)).toBeNull();
    expect(UNSUBSCRIBE_PURPOSE).toBe("unsubscribe_reminders");
  });

  it("refuses a missing or malformed token, and everything when the secret is missing", async () => {
    for (const t of [undefined, null, "", ".", USER, `${USER}.`, "not-a-token", 42, "x".repeat(500)]) {
      expect(await verifyUnsubscribeToken(t, SECRET)).toBeNull();
    }
    const token = await makeUnsubscribeToken(USER, SECRET);
    expect(await verifyUnsubscribeToken(token, "")).toBeNull();
    expect(await verifyUnsubscribeToken(token, undefined)).toBeNull();
    await expect(makeUnsubscribeToken(USER, "")).rejects.toThrow(/UNSUBSCRIBE_SECRET/);
  });

  it("puts the token after # on the site's /unsubscribe page", () => {
    expect(unsubscribeLink("https://app.example.org/", "abc.def")).toBe("https://app.example.org/unsubscribe#token=abc.def");
  });
});
