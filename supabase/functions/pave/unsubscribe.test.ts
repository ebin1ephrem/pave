import { describe, expect, it, vi } from "vitest";
import { makeUnsubscribeToken } from "../_shared/unsubscribe-token";
import { BAD_LINK, FAILED, ONE_CLICK_BAD, ONE_CLICK_DONE, oneClickUnsubscribe, pageFor, UNSUBSCRIBED, unsubscribeReminders } from "./unsubscribe";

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

describe("the one-click unsubscribe link (List-Unsubscribe-Post)", () => {
  const FN = "https://project.supabase.co/functions/v1/pave";
  const link = async (token?: string) => {
    const url = new URL(FN);
    url.searchParams.set("action", "unsubscribe_reminders_one_click");
    if (token !== undefined) url.searchParams.set("token", token);
    return url;
  };
  const oneClickDeps = (error: { message: string } | null = null) => ({
    ...deps(error),
    page: pageFor("https://app.example.org"),
    allow: vi.fn(async () => {}),
  });

  it("a valid token by POST turns reminders off and answers 200 plainly", async () => {
    const d = oneClickDeps();
    const r = await oneClickUnsubscribe("POST", await link(await makeUnsubscribeToken(USER, SECRET)), d);
    expect(r).toEqual({ status: 200, body: ONE_CLICK_DONE });
    expect(d.unsubscribe).toHaveBeenCalledWith(USER);
    expect(d.allow).toHaveBeenCalledWith(USER);
  });

  it("a tampered, wrong-purpose or missing token is refused with 400 and changes nothing", async () => {
    const good = await makeUnsubscribeToken(USER, SECRET);
    for (const token of [good.slice(0, -2) + "xx", await makeUnsubscribeToken(USER, SECRET, "other"), "", undefined]) {
      const d = oneClickDeps();
      expect(await oneClickUnsubscribe("POST", await link(token), d)).toEqual({ status: 400, body: ONE_CLICK_BAD });
      expect(d.unsubscribe).not.toHaveBeenCalled();
    }
  });

  it("a GET never unsubscribes: it sends the person to the page, token after #", async () => {
    const d = oneClickDeps();
    const token = await makeUnsubscribeToken(USER, SECRET);
    const r = await oneClickUnsubscribe("GET", await link(token), d);
    expect(r.status).toBe(303);
    expect(r.headers?.Location).toBe(`https://app.example.org/unsubscribe#token=${encodeURIComponent(token)}`);
    expect(d.unsubscribe).not.toHaveBeenCalled();
  });

  it("any other method is refused with 405 and changes nothing", async () => {
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      const d = oneClickDeps();
      const r = await oneClickUnsubscribe(method, await link(await makeUnsubscribeToken(USER, SECRET)), d);
      expect(r).toMatchObject({ status: 405, headers: { Allow: "POST, GET" } });
      expect(d.unsubscribe).not.toHaveBeenCalled();
    }
  });

  it("answers the same for an account that no longer exists", async () => {
    const other = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
    const a = await oneClickUnsubscribe("POST", await link(await makeUnsubscribeToken(USER, SECRET)), oneClickDeps());
    const b = await oneClickUnsubscribe("POST", await link(await makeUnsubscribeToken(other, SECRET)), oneClickDeps());
    expect(a).toEqual(b);
  });
});
