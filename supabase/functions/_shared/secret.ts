// Shared-secret check for calls that carry no sign-in (the daily dispatch job).
// Plain TypeScript with no Deno globals, so Vitest can test it.

const enc = new TextEncoder();

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

/**
 * Compares two strings in constant time. Both are hashed first, so the comparison always runs over
 * 32 bytes whatever the inputs' lengths, and every byte is compared before the answer is known.
 * A missing or empty value never matches.
 */
export async function safeEqual(a: string | null | undefined, b: string | null | undefined): Promise<boolean> {
  const present = typeof a === "string" && a.length > 0 && typeof b === "string" && b.length > 0;
  const [x, y] = await Promise.all([digest(present ? a : "\u0000a"), digest(present ? b : "\u0000b")]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return present && diff === 0;
}
