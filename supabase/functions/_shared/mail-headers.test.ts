import { describe, expect, it } from "vitest";
import { GENERAL_HEADERS, headersAreSafe, headersFor, MAILTO_UNSUBSCRIBE, ONE_CLICK_ACTION, oneClickUrl } from "./mail-headers";

const FN = "https://project.supabase.co/functions/v1/pave";

describe("List-Unsubscribe headers per email type", () => {
  it("reminders: our https one-click link plus List-Unsubscribe-Post", () => {
    const url = oneClickUrl(FN, "abc.def")!;
    expect(url).toBe(`${FN}?action=${ONE_CLICK_ACTION}&token=abc.def`);
    expect(headersFor("reminder", url)).toEqual({ "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  });

  it("every other email: the mailto to hello@merstra.com with subject Unsubscribe, and no one-click header", () => {
    expect(MAILTO_UNSUBSCRIBE).toBe("mailto:hello@merstra.com?subject=Unsubscribe");
    for (const t of ["invitation", "checkpoint_opened", "evidence_requested", "checkpoint_reopened", "lead_confirmation", "staff_notification"]) {
      expect(headersFor(t, oneClickUrl(FN, "abc.def"))).toEqual({ "List-Unsubscribe": "<mailto:hello@merstra.com?subject=Unsubscribe>" });
    }
    expect(GENERAL_HEADERS).toEqual({ "List-Unsubscribe": "<mailto:hello@merstra.com?subject=Unsubscribe>" });
  });

  it("a reminder without a one-click link (no secret, or not https) falls back to the mailto", () => {
    expect(oneClickUrl("http://localhost:54321/functions/v1/pave", "abc.def")).toBeNull();
    expect(oneClickUrl("not a url", "abc.def")).toBeNull();
    expect(oneClickUrl(FN, "")).toBeNull();
    expect(headersFor("reminder", null)).toEqual(GENERAL_HEADERS);
    expect(headersFor("reminder", "http://insecure.example.org/x")).toEqual(GENERAL_HEADERS);
  });

  it("the token goes in the query only, and keeps the page link's # out", () => {
    const url = new URL(oneClickUrl(`${FN}?old=1#frag`, "a/b+c")!);
    expect(url.hash).toBe("");
    expect([...url.searchParams.keys()]).toEqual(["action", "token"]);
    expect(url.searchParams.get("token")).toBe("a/b+c");
  });

  it("accepts only safe header values", () => {
    expect(headersAreSafe(headersFor("reminder", oneClickUrl(FN, "abc.def")))).toBe(true);
    expect(headersAreSafe(GENERAL_HEADERS)).toBe(true);
    expect(headersAreSafe({ "List-Unsubscribe": "<http://x.example.org>" })).toBe(false);
    expect(headersAreSafe({ "List-Unsubscribe": "https://x.example.org" })).toBe(false);
    expect(headersAreSafe({ "List-Unsubscribe-Post": "yes" })).toBe(false);
    expect(headersAreSafe({ "X-Test": "a\r\nBcc: someone" })).toBe(false);
  });
});
