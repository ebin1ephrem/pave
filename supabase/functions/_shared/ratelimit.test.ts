import { describe, expect, it } from "vitest";
import {
  actionChecks,
  clientIp,
  hashIp,
  INVITE_PER_IP,
  INVITE_PER_USER,
  PUBLIC_PER_IP,
  publicChecks,
  withinLimits,
  type Hit,
} from "./ratelimit";

const headers = (h: Record<string, string>) => ({ get: (k: string) => h[k.toLowerCase()] ?? null });

/** An in-memory stand-in for public.rate_limit_hit (one window, never expires). */
function memoryHit(): Hit & { calls: string[] } {
  const counts = new Map<string, number>();
  const calls: string[] = [];
  const hit: Hit = async (bucket, limit) => {
    calls.push(bucket);
    const n = (counts.get(bucket) ?? 0) + 1;
    counts.set(bucket, n);
    return n <= limit;
  };
  return Object.assign(hit, { calls });
}

describe("clientIp", () => {
  it("takes the first x-forwarded-for entry", () => {
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });
  it("falls back to x-real-ip, then unknown", () => {
    expect(clientIp(headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(headers({}))).toBe("unknown");
  });
});

describe("hashIp", () => {
  it("is stable, salted and never contains the IP", async () => {
    const a = await hashIp("203.0.113.7", "salt-one");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashIp("203.0.113.7", "salt-one")).toBe(a);
    expect(await hashIp("203.0.113.7", "salt-two")).not.toBe(a);
    expect(await hashIp("203.0.113.8", "salt-one")).not.toBe(a);
    expect(a).not.toContain("203");
  });
  it("refuses to hash without a salt", async () => {
    await expect(hashIp("203.0.113.7", "")).rejects.toThrow(/RATE_LIMIT_SALT/);
  });
});

describe("choosing checks", () => {
  it("limits public calls per IP hash", () => {
    expect(publicChecks("h")).toEqual([{ bucket: "public:ip:h", rule: PUBLIC_PER_IP }]);
  });
  it("limits each invite action per user and per IP hash", () => {
    for (const action of ["invite_customer_admin", "invite_manager", "invite_founder"]) {
      expect(actionChecks(action, "u1", "h")).toEqual([
        { bucket: "invite:user:u1", rule: INVITE_PER_USER },
        { bucket: "invite:ip:h", rule: INVITE_PER_IP },
      ]);
    }
  });
  it("adds nothing for other actions", () => {
    expect(actionChecks("notify_checkpoint_opened", "u1", "h")).toEqual([]);
    expect(actionChecks(undefined, "u1", "h")).toEqual([]);
  });
});

describe("withinLimits", () => {
  it("allows up to the limit, then refuses", async () => {
    const hit = memoryHit();
    const checks = publicChecks("h");
    for (let i = 0; i < PUBLIC_PER_IP.limit; i++) expect(await withinLimits(checks, hit)).toBe(true);
    expect(await withinLimits(checks, hit)).toBe(false);
  });
  it("keeps users and IPs apart", async () => {
    const hit = memoryHit();
    for (let i = 0; i < INVITE_PER_USER.limit; i++) await withinLimits(actionChecks("invite_founder", "u1", "h1"), hit);
    expect(await withinLimits(actionChecks("invite_founder", "u1", "h2"), hit)).toBe(false);
    expect(await withinLimits(actionChecks("invite_founder", "u2", "h3"), hit)).toBe(true);
  });
  it("stops at the first refusal without counting the later buckets", async () => {
    const hit = memoryHit();
    const refuseFirst: Hit = async (bucket, limit, window) => (bucket.startsWith("invite:user") ? false : hit(bucket, limit, window));
    expect(await withinLimits(actionChecks("invite_manager", "u1", "h"), refuseFirst)).toBe(false);
    expect(hit.calls).toEqual([]);
  });
  it("passes when there is nothing to check", async () => {
    expect(await withinLimits([], memoryHit())).toBe(true);
  });
});
