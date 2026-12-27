import { afterEach, describe, expect, it, vi } from "vitest";
import { addStartupAndInvite, INVITE_FAILED_AFTER_ADD } from "./add-startup";

const form = { name: "Acme", sector: "Health", email: "founder@example.org", founder: "Ada" };

afterEach(() => vi.restoreAllMocks());

describe("addStartupAndInvite", () => {
  it("says the startup was added when only the invitation failed, and clears the form", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const addStartup = vi.fn(async () => "s1");
    const out = await addStartupAndInvite(form, { addStartup, inviteFounder: async () => Promise.reject(new Error("duplicate key value violates unique constraint")) });
    expect(out).toEqual({ tone: "error", text: INVITE_FAILED_AFTER_ADD, added: true });
    expect(out.text).toBe("Startup added, but the invitation failed. Use Invite founder on its card.");
    expect(addStartup).toHaveBeenCalledTimes(1);
  });

  it("keeps the form when the startup itself was not created, and sends no invitation", async () => {
    const inviteFounder = vi.fn();
    const out = await addStartupAndInvite(form, { addStartup: async () => Promise.reject(new Error("A startup with this name already exists.")), inviteFounder });
    expect(out.added).toBe(false);
    expect(out.tone).toBe("error");
    expect(inviteFounder).not.toHaveBeenCalled();
  });

  it("adds and invites", async () => {
    const out = await addStartupAndInvite(form, { addStartup: async () => "s1", inviteFounder: async () => [{ to_email: "founder@example.org", status: "sent", detail: null }] });
    expect(out).toEqual({ tone: "ok", text: "Startup added. Founder invited. 1 email sent.", added: true });
  });

  it("adds without inviting when no email is given", async () => {
    const inviteFounder = vi.fn();
    const out = await addStartupAndInvite({ ...form, email: "  " }, { addStartup: async () => "s1", inviteFounder });
    expect(out).toEqual({ tone: "ok", text: "Startup added.", added: true });
    expect(inviteFounder).not.toHaveBeenCalled();
  });
});
