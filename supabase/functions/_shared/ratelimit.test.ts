import { describe, expect, it } from "vitest";
import {
  actionChecks,
  BULK_PER_IP,
  BULK_PER_USER,
  clientIp,
  COFOUNDER_PER_IP,
  COFOUNDER_PER_USER,
  hashIp,
  INVITE_PER_IP,
  INVITE_PER_USER,
  PUBLIC_PER_IP,
  publicChecks,
  ONE_CLICK_PER_USER,
  oneClickChecks,
  UNSUBSCRIBE_PER_IP,
  unsubscribeChecks,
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
  it("limits the unsubscribe link per IP hash, on top of the public limit", () => {
    expect(unsubscribeChecks("h")).toEqual([{ bucket: "unsubscribe:ip:h", rule: UNSUBSCRIBE_PER_IP }]);
    expect(UNSUBSCRIBE_PER_IP).toEqual({ name: "unsubscribe:ip", limit: 10, windowSeconds: 3600 });
    expect(actionChecks("unsubscribe_reminders", "u", "h")).toEqual([]);
  });
  it("limits the one-click header link per person, since mail providers post from shared IPs", () => {
    expect(oneClickChecks("u1")).toEqual([{ bucket: "unsubscribe:user:u1", rule: ONE_CLICK_PER_USER }]);
    expect(ONE_CLICK_PER_USER).toEqual({ name: "unsubscribe:user", limit: 5, windowSeconds: 3600 });
  });
  it("limits each invite action per user and per IP hash", () => {
    for (const action of ["invite_customer_admin", "invite_manager", "invite_founder"]) {
      expect(actionChecks(action, "u1", "h")).toEqual([
        { bucket: "invite:user:u1", rule: INVITE_PER_USER },
        { bucket: "invite:ip:h", rule: INVITE_PER_IP },
      ]);
    }
  });
  it("counts each bulk founder call once, in its own buckets", () => {
    for (const action of ["link_founders", "release_invites"]) {
      expect(actionChecks(action, "u1", "h")).toEqual([
        { bucket: "bulk:user:u1", rule: BULK_PER_USER },
        { bucket: "bulk:ip:h", rule: BULK_PER_IP },
      ]);
    }
  });
  it("lets a 40-row import, Send invites and a few resends through without weakening the public limit", async () => {
    const hit = memoryHit();
    const call = async (action: string) => (await withinLimits(publicChecks("h"), hit)) && (await withinLimits(actionChecks(action, "u1", "h"), hit));
    // Import: one link_founders call per 50 rows; then one Send invites; then five Resend clicks.
    const results = [await call("link_founders"), await call("release_invites")];
    for (let i = 0; i < 5; i++) results.push(await call("invite_founder"));
    expect(results.every(Boolean)).toBe(true);
    expect(PUBLIC_PER_IP).toEqual({ name: "public:ip", limit: 30, windowSeconds: 60 });
    // The 40 per-row invite calls the old screen made would have been refused after 20.
    const old = memoryHit();
    const oldResults: boolean[] = [];
    for (let i = 0; i < 40; i++) oldResults.push(await withinLimits(actionChecks("invite_founder", "u1", "h"), old));
    expect(oldResults.filter(Boolean)).toHaveLength(INVITE_PER_USER.limit);
  });
  it("stops bulk calls past their own limit", async () => {
    const hit = memoryHit();
    const out: boolean[] = [];
    for (let i = 0; i < BULK_PER_USER.limit + 1; i++) out.push(await withinLimits(actionChecks("release_invites", "u1", "h"), hit));
    expect(out.at(-1)).toBe(false);
  });
  it("limits co-founder adds per user and per IP, per day", async () => {
    expect(actionChecks("add_cofounder", "u1", "h")).toEqual([
      { bucket: "cofounder:user:u1", rule: COFOUNDER_PER_USER },
      { bucket: "cofounder:ip:h", rule: COFOUNDER_PER_IP },
    ]);
    expect(COFOUNDER_PER_USER.windowSeconds).toBe(86400);
    const hit = memoryHit();
    const out: boolean[] = [];
    for (let i = 0; i < COFOUNDER_PER_USER.limit + 1; i++) out.push(await withinLimits(actionChecks("add_cofounder", "u1", "h"), hit));
    expect(out.filter(Boolean)).toHaveLength(COFOUNDER_PER_USER.limit);
    expect(await withinLimits(actionChecks("add_cofounder", "u2", "h"), hit)).toBe(true);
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
