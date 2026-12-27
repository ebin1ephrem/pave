// Signed tokens for the "Stop these reminders" link in reminder emails.
// A token is "<user id>.<signature>", where the signature is HMAC-SHA256 over the purpose and the
// user id, keyed with UNSUBSCRIBE_SECRET. It is made when the email is sent and never stored; the
// pave function checks it when the link is used. It can only ever turn that person's reminder
// emails off, so it does not expire.
// Plain TypeScript with no Deno globals, so Vitest can test it.

import { safeEqual } from "./secret.ts";

/** What the token is for. A token made for any other purpose never verifies here. */
export const UNSUBSCRIBE_PURPOSE = "unsubscribe_reminders";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(secret: string, purpose: string, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${purpose}\u0000${userId.toLowerCase()}`));
  return base64url(new Uint8Array(mac));
}

/** A token for one person's unsubscribe link. Throws when the secret or the user id is missing or malformed. */
export async function makeUnsubscribeToken(userId: string, secret: string | null | undefined, purpose = UNSUBSCRIBE_PURPOSE): Promise<string> {
  if (!secret?.trim()) throw new Error("UNSUBSCRIBE_SECRET is not set.");
  if (!UUID_RE.test(userId)) throw new Error("Not a user id.");
  return `${userId.toLowerCase()}.${await sign(secret.trim(), purpose, userId)}`;
}

/**
 * The user id a token was made for, or null when it is missing, malformed, signed with another
 * secret or for another purpose. The signature is compared in constant time (safeEqual).
 */
export async function verifyUnsubscribeToken(token: unknown, secret: string | null | undefined): Promise<string | null> {
  if (typeof token !== "string" || token.length > 200 || !secret?.trim()) return null;
  const dot = token.indexOf(".");
  const userId = dot > 0 ? token.slice(0, dot) : "";
  const given = dot > 0 ? token.slice(dot + 1) : "";
  const wellFormed = UUID_RE.test(userId) && /^[A-Za-z0-9_-]{43}$/.test(given);
  // Always compute and compare, so a malformed token takes as long as a well-formed one.
  const expected = await sign(secret.trim(), UNSUBSCRIBE_PURPOSE, wellFormed ? userId : "00000000-0000-0000-0000-000000000000");
  const same = await safeEqual(given || "-", expected);
  return wellFormed && same ? userId.toLowerCase() : null;
}

/** The link printed in a reminder email. The token goes after "#", so it never reaches server logs or referrers. */
export function unsubscribeLink(site: string, token: string): string {
  return `${site.replace(/\/+$/, "")}/unsubscribe#token=${encodeURIComponent(token)}`;
}
