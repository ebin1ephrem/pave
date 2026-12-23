// Rate limits for the "pave" server function. The counting happens in the database
// (public.rate_limit_hit); this module decides which buckets to count and stops at the first refusal.
// Plain TypeScript with no Deno globals, so Vitest can test it.

export interface Rule {
  /** Prefix of the bucket key, e.g. "invite:user". */
  name: string;
  limit: number;
  windowSeconds: number;
}

/** Anything that reaches the function before a sign-in is proven: dispatch attempts and unsigned calls. */
export const PUBLIC_PER_IP: Rule = { name: "public:ip", limit: 30, windowSeconds: 60 };
/** Invitations create accounts and send email, so they are limited per signed-in user and per IP. */
export const INVITE_PER_USER: Rule = { name: "invite:user", limit: 20, windowSeconds: 3600 };
export const INVITE_PER_IP: Rule = { name: "invite:ip", limit: 60, windowSeconds: 3600 };

export const INVITE_ACTIONS: ReadonlySet<string> = new Set(["invite_customer_admin", "invite_manager", "invite_founder"]);

/**
 * Bulk founder actions (link_founders, release_invites) handle up to 50 founders in one call, so
 * each call is counted once against its own, smaller limit. A 40-row import and its "Send invites"
 * are one call each. The public limit still counts every call before sign-in, unchanged.
 */
export const BULK_PER_USER: Rule = { name: "bulk:user", limit: 10, windowSeconds: 3600 };
export const BULK_PER_IP: Rule = { name: "bulk:ip", limit: 30, windowSeconds: 3600 };
export const BULK_ACTIONS: ReadonlySet<string> = new Set(["link_founders", "release_invites"]);

/** A founder adding a co-founder creates an account and sends email: limited per user and per IP, per day. */
export const COFOUNDER_PER_USER: Rule = { name: "cofounder:user", limit: 10, windowSeconds: 86400 };
export const COFOUNDER_PER_IP: Rule = { name: "cofounder:ip", limit: 30, windowSeconds: 86400 };
export const COFOUNDER_ACTIONS: ReadonlySet<string> = new Set(["add_cofounder"]);

/**
 * The "Stop these reminders" link (unsubscribe_reminders) needs no sign-in. Besides the public
 * limit every call gets, each IP may use it this many times an hour.
 */
export const UNSUBSCRIBE_PER_IP: Rule = { name: "unsubscribe:ip", limit: 10, windowSeconds: 3600 };

export interface Check {
  bucket: string;
  rule: Rule;
}

/** Counts one hit in a bucket and says whether it is still within the limit. */
export type Hit = (bucket: string, limit: number, windowSeconds: number) => Promise<boolean>;

/** The caller's IP: the first entry of x-forwarded-for, else x-real-ip, else "unknown". */
export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** SHA-256 of salt + value, hex. Used so raw IPs and email addresses never reach a bucket key. */
export async function saltedHash(value: string, salt: string): Promise<string> {
  if (!salt) throw new Error("RATE_LIMIT_SALT is not set.");
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}\u0000${value}`)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 of salt + IP, hex. The raw IP is never stored. */
export const hashIp = (ip: string, salt: string): Promise<string> => saltedHash(ip, salt);

/** Counts hits with public.rate_limit_hit through a service-role client. Throws if the count fails. */
export function rpcHit(client: {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}): Hit {
  return async (bucket, limit, windowSeconds) => {
    const { data, error } = await client.rpc("rate_limit_hit", { _bucket: bucket, _limit: limit, _window_seconds: windowSeconds });
    if (error) throw new Error(`rate_limit_hit failed: ${error.message}`);
    return data === true;
  };
}

/** The check for any call before sign-in. */
export function publicChecks(ipHash: string): Check[] {
  return [{ bucket: `${PUBLIC_PER_IP.name}:${ipHash}`, rule: PUBLIC_PER_IP }];
}

/**
 * The one-click link in a reminder's header is posted by the mail provider's servers (Gmail's, for
 * example), so many people share a few IPs. It is counted per person instead, once the token is
 * checked; the public per-IP limit still applies before that.
 */
export const ONE_CLICK_PER_USER: Rule = { name: "unsubscribe:user", limit: 5, windowSeconds: 3600 };

export function oneClickChecks(userId: string): Check[] {
  return [{ bucket: `${ONE_CLICK_PER_USER.name}:${userId}`, rule: ONE_CLICK_PER_USER }];
}

/** The extra check for the unsubscribe link, after the public one. */
export function unsubscribeChecks(ipHash: string): Check[] {
  return [{ bucket: `${UNSUBSCRIBE_PER_IP.name}:${ipHash}`, rule: UNSUBSCRIBE_PER_IP }];
}

/** The checks for a signed-in action. Only invitations, bulk founder actions and co-founder adds are limited here. */
export function actionChecks(action: unknown, userId: string, ipHash: string): Check[] {
  if (typeof action !== "string") return [];
  const [user, ip] = INVITE_ACTIONS.has(action)
    ? [INVITE_PER_USER, INVITE_PER_IP]
    : BULK_ACTIONS.has(action)
      ? [BULK_PER_USER, BULK_PER_IP]
      : COFOUNDER_ACTIONS.has(action)
        ? [COFOUNDER_PER_USER, COFOUNDER_PER_IP]
        : [];
  if (!user || !ip) return [];
  return [
    { bucket: `${user.name}:${userId}`, rule: user },
    { bucket: `${ip.name}:${ipHash}`, rule: ip },
  ];
}

/** Runs the checks in order and stops at the first one over its limit. True when every check passed. */
export async function withinLimits(checks: Check[], hit: Hit): Promise<boolean> {
  for (const c of checks) {
    if (!(await hit(c.bucket, c.rule.limit, c.rule.windowSeconds))) return false;
  }
  return true;
}
