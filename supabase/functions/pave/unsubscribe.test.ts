import { describe, expect, it, vi } from "vitest";
import { makeUnsubscribeToken } from "../_shared/unsubscribe-token";
import { BAD_LINK, FAILED, UNSUBSCRIBED, unsubscribeReminders } from "./unsubscribe";

const SECRET = "test-secret-not-real";
const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const deps = (error: { message: string } | null = null) => ({ secret: SECRET, unsubscribe: vi.fn(async () => ({ error })), log: vi.fn() });

describe("the unsubscribe_reminders action", () => {
  it("turns reminders off for the person a valid token names and answers plainly", async () => {
    const d = deps();
    const r = await unsubscribeReminders({ token: await makeUnsubscribeToken(USER, SECRET) }, d);
    expect(r).toEqual({ status: 200, body: { ok: true, message: UNSUBSCRIBED } });
    expect(d.unsubscribe).toHaveBeenCalledWith(USER);
  });

  it("gives the same answer whether or not the account exists (the database says nothing either)", async () => {
    const other = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
    const a = await unsubscribeReminders({ token: await makeUnsubscribeToken(USER, SECRET) }, deps());
    const b = await unsubscribeReminders({ token: await makeUnsubscribeToken(other, SECRET) }, deps());
    expect(a).toEqual(b);
  });

  it("refuses a missing, tampered or wrong-purpose token without touching the database", async () => {
    const good = await makeUnsubscribeToken(USER, SECRET);
    for (const token of [undefined, "", "junk", good.slice(0, -2) + "xx", await makeUnsubscribeToken(USER, SECRET, "other_purpose")]) {
      const d = deps();
      expect(await unsubscribeReminders({ token }, d)).toEqual({ status: 400, body: { error: BAD_LINK } });
      expect(d.unsubscribe).not.toHaveBeenCalled();
    }
  });

  it("refuses every link, and says why in the log, when the secret is not set", async () => {
    const d = { ...deps(), secret: undefined };
    expect((await unsubscribeReminders({ token: await makeUnsubscribeToken(USER, SECRET) }, d)).status).toBe(400);
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("UNSUBSCRIBE_SECRET is not set"));
  });

  it("answers with a plain failure, and logs without addresses, when the database fails", async () => {
    const d = deps({ message: "insert failed for person@example.org" });
    expect(await unsubscribeReminders({ token: await makeUnsubscribeToken(USER, SECRET) }, d)).toEqual({ status: 500, body: { error: FAILED } });
    expect(String(d.log.mock.calls[0]?.[0])).not.toContain("person@example.org");
  });
});
