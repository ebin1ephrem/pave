import { describe, expect, it, vi } from "vitest";
import { anyAllowed, prepareFounderInvite, type FounderInviteDeps } from "./invite-steps";
import { Refused } from "./refused";

const STARTUP = { name: "Startup A", tenant_id: "t1" };
const deps = (over: Partial<FounderInviteDeps> & { rights?: Record<string, boolean | Error> } = {}) => {
  const rights = over.rights ?? { is_merstra_admin: false, manages_startup: true };
  return {
    can: vi.fn(async (fn: string) => {
      const r = rights[fn];
      if (r instanceof Error) throw r;
      return r === true;
    }),
    site: vi.fn(() => "https://app.example.org"),
    checkEmail: vi.fn((raw: unknown) =>
      typeof raw === "string" && raw.includes("@") ? { ok: true as const, email: raw.toLowerCase() } : { ok: false as const, error: "Enter a valid email address." },
    ),
    startup: vi.fn(async () => STARTUP),
    findUser: vi.fn(async () => null),
    createUser: vi.fn(async () => "new-user"),
    ...over,
  };
};
const input = { startupId: "s1", email: "Founder@Example.org", fullName: "Founder" };

describe("anyAllowed: the permission checks run together but answer like a || b", () => {
  it("the first yes wins, and a later check's error is ignored as it would never have run", async () => {
    expect(await anyAllowed([async () => true, async () => Promise.reject(new Error("never ran"))])).toBe(true);
    expect(await anyAllowed([async () => false, async () => true])).toBe(true);
    expect(await anyAllowed([async () => false, async () => false])).toBe(false);
  });
  it("an earlier check's error is thrown, as before", async () => {
    const e = new Refused("Your rights could not be checked.", 403);
    await expect(anyAllowed([async () => Promise.reject(e), async () => true])).rejects.toBe(e);
    await expect(anyAllowed([async () => false, async () => Promise.reject(e)])).rejects.toBe(e);
  });
});

describe("prepareFounderInvite", () => {
  it("a caller who may not invite is refused with the same 403, and no account is created", async () => {
    const d = deps({ rights: { is_merstra_admin: false, manages_startup: false } });
    await expect(prepareFounderInvite(input, d)).rejects.toEqual(new Refused("You do not manage this startup.", 403));
    await expect(prepareFounderInvite(input, d)).rejects.toMatchObject({ status: 403 });
    expect(d.createUser).not.toHaveBeenCalled();
    expect(d.site).not.toHaveBeenCalled();
  });

  it("the refusal comes before a bad email or a missing startup, as before", async () => {
    const d = deps({
      rights: { is_merstra_admin: false, manages_startup: false },
      startup: vi.fn(async () => Promise.reject(new Refused("That startup does not exist."))),
    });
    await expect(prepareFounderInvite({ ...input, email: "nope" }, d)).rejects.toMatchObject({ message: "You do not manage this startup.", status: 403 });
  });

  it("a rights check that fails still answers 'Your rights could not be checked.'", async () => {
    const d = deps({ rights: { is_merstra_admin: new Refused("Your rights could not be checked.", 403), manages_startup: true } });
    await expect(prepareFounderInvite(input, d)).rejects.toMatchObject({ message: "Your rights could not be checked.", status: 403 });
  });

  it("then a bad email (400), then a missing startup, in that order; no account is created", async () => {
    const missing = deps({ startup: vi.fn(async () => Promise.reject(new Refused("That startup does not exist."))) });
    await expect(prepareFounderInvite({ ...input, email: "nope" }, missing)).rejects.toMatchObject({ message: "Enter a valid email address.", status: 400 });
    await expect(prepareFounderInvite(input, missing)).rejects.toMatchObject({ message: "That startup does not exist.", status: 400 });
    expect(missing.createUser).not.toHaveBeenCalled();
    expect(missing.findUser).toHaveBeenCalledTimes(1);
  });

  it("starts the checks, the startup read and the account lookup together", async () => {
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const d = deps({
      can: vi.fn(async (fn: string) => (started.push(fn), await gate, fn === "manages_startup")),
      startup: vi.fn(async () => (started.push("startup"), await gate, STARTUP)),
      findUser: vi.fn(async () => (started.push("findUser"), await gate, null)),
    });
    const p = prepareFounderInvite(input, d);
    await Promise.resolve();
    expect(started.sort()).toEqual(["findUser", "is_merstra_admin", "manages_startup", "startup"]);
    release();
    expect(await p).toEqual({ site: "https://app.example.org", email: "founder@example.org", startup: STARTUP, user: "new-user" });
  });

  it("uses an existing account and creates one only when there is none", async () => {
    const existing = deps({ findUser: vi.fn(async () => "old-user") });
    expect((await prepareFounderInvite(input, existing)).user).toBe("old-user");
    expect(existing.createUser).not.toHaveBeenCalled();
    const fresh = deps();
    expect((await prepareFounderInvite(input, fresh)).user).toBe("new-user");
    expect(fresh.createUser).toHaveBeenCalledWith("founder@example.org", "Founder");
  });

  it("a Merstra admin may invite even if the manager check fails", async () => {
    const d = deps({ rights: { is_merstra_admin: true, manages_startup: new Refused("Your rights could not be checked.", 403) } });
    expect((await prepareFounderInvite(input, d)).user).toBe("new-user");
  });
});
