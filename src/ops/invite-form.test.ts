import { describe, expect, it } from "vitest";
import { afterInvite } from "./invite-form";

describe("the Invite founder form after sending", () => {
  const typed = { email: "founder@example.org", name: "Asha" };

  it("clears the email and name after a successful invite, and returns focus to Invite founder", () => {
    expect(afterInvite(true, typed)).toEqual({ fields: { email: "", name: "" }, focus: "invite-button" });
  });

  it("keeps what was typed after a failure, with focus on the email to correct it", () => {
    const r = afterInvite(false, typed);
    expect(r).toEqual({ fields: typed, focus: "email" });
    expect(r.fields).not.toBe(typed);
  });

  it("is what the Startups page uses for the invite form", async () => {
    const src = (await import("node:fs")).readFileSync(new URL("../pages/manager/startups.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/afterInvite\(ok, \{ email, name \}\)/);
  });
});
