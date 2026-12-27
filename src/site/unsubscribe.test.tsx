import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Unsubscribe from "./pages/unsubscribe";
import { FAILED_TEXT, NO_TOKEN_TEXT, stopReminders, tokenFrom, UNSUBSCRIBED_TEXT } from "./unsubscribe";

function fakeFetch(status: number, body: unknown = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  return Object.assign(fn, { calls });
}

describe("the unsubscribe link", () => {
  it("reads the token from #token=, then ?token=, and nothing else", () => {
    expect(tokenFrom("#token=abc.def")).toBe("abc.def");
    expect(tokenFrom("", "?token=abc.def")).toBe("abc.def");
    expect(tokenFrom("#token=%61bc.def")).toBe("abc.def");
    expect(tokenFrom("")).toBeNull();
    expect(tokenFrom("#token=", "?other=1")).toBeNull();
  });

  it("posts only the action and the token, with no sign-in, and confirms plainly", async () => {
    const f = fakeFetch(200, { ok: true });
    expect(await stopReminders("abc.def", f, "https://x.supabase.co/functions/v1/pave")).toEqual({ ok: true, message: UNSUBSCRIBED_TEXT });
    expect(f.calls[0]!.url).toBe("https://x.supabase.co/functions/v1/pave");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ action: "unsubscribe_reminders", token: "abc.def" });
    expect(new Headers(f.calls[0]!.init.headers).has("Authorization")).toBe(false);
  });

  it("shows the server's plain refusal, or a generic failure", async () => {
    expect(await stopReminders("bad", fakeFetch(400, { error: "This link is not valid." }), "u")).toEqual({ ok: false, message: "This link is not valid." });
    expect(await stopReminders("t", fakeFetch(500), "u")).toEqual({ ok: false, message: FAILED_TEXT });
    const broken = async () => {
      throw new Error("offline");
    };
    expect(await stopReminders("t", broken, "u")).toEqual({ ok: false, message: FAILED_TEXT });
  });
});

describe("the /unsubscribe page", () => {
  const render = (token: string | null) => renderToStaticMarkup(<MemoryRouter><Unsubscribe initialToken={token} /></MemoryRouter>);

  it("with a token, explains what stops and what does not, and waits for the button", () => {
    const html = render("abc.def");
    expect(html).toContain("Stop reminder emails");
    expect(html).toContain("Invitations and other messages about your assessment still arrive.");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Stop reminder emails<\/button>/);
    expect(html).not.toContain(UNSUBSCRIBED_TEXT);
  });

  it("without a token, says the link is not complete and offers no button", () => {
    const html = render(null);
    expect(html).toContain(NO_TOKEN_TEXT.slice(0, 30));
    expect(html).toContain('role="alert"');
    expect(html).not.toMatch(/<button[^>]*>Stop reminder emails/);
  });

  it("stores nothing on the device", async () => {
    const page = (await import("node:fs")).readFileSync(new URL("./pages/unsubscribe.tsx", import.meta.url), "utf8");
    const logic = (await import("node:fs")).readFileSync(new URL("./unsubscribe.ts", import.meta.url), "utf8");
    for (const src of [page, logic]) expect(src).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
  });
});
