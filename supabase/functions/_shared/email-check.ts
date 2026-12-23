// Server-side checks for invitation email addresses: format, throwaway domains, common typos.
// Plain TypeScript with no Deno globals, so Vitest can test it.

export type EmailCheck =
  | { ok: true; email: string }
  | { ok: false; error: string; suggestion?: string };

/** Throwaway-mail services. A subdomain of one of these is blocked too. Kept short and well known on purpose. */
export const DISPOSABLE_DOMAINS: ReadonlySet<string> = new Set([
  "10minutemail.com", "10minutemail.net", "20minutemail.com", "33mail.com", "anonaddy.me", "burnermail.io",
  "discard.email", "dispostable.com", "emailondeck.com", "fakeinbox.com", "getairmail.com", "getnada.com",
  "guerrillamail.biz", "guerrillamail.com", "guerrillamail.de", "guerrillamail.info", "guerrillamail.net",
  "guerrillamail.org", "guerrillamailblock.com", "harakirimail.com", "incognitomail.org", "mailcatch.com",
  "maildrop.cc", "mailinator.com", "mailinator.net", "mailnesia.com", "mailpoof.com", "mintemail.com",
  "moakt.com", "mohmal.com", "mytemp.email", "nada.email", "sharklasers.com", "spamgourmet.com",
  "temp-mail.io", "temp-mail.org", "tempail.com", "tempinbox.com", "tempmail.com", "tempmail.dev",
  "tempmail.net", "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.de",
  "trashmail.net", "yopmail.com", "yopmail.fr", "yopmail.net",
]);

/** Misspelt domains of common providers, mapped to the domain that was probably meant. */
export const DOMAIN_TYPOS: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com", "gmal.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com", "gmali.com": "gmail.com", "gmil.com": "gmail.com", "googlemail.co": "googlemail.com",
  "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmil.com": "hotmail.com",
  "hotmail.co": "hotmail.com", "homtail.com": "hotmail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yhoo.com": "yahoo.com", "yahoo.co": "yahoo.com", "yaoo.com": "yahoo.com",
  "outlok.com": "outlook.com", "outllook.com": "outlook.com", "outloo.com": "outlook.com", "outlook.co": "outlook.com",
  "iclod.com": "icloud.com", "icloud.co": "icloud.com", "icoud.com": "icloud.com",
  "protonmial.com": "protonmail.com", "protonmail.co": "protonmail.com",
};

/** Misspelt top-level domains, for any provider. */
const TLD_TYPOS: Readonly<Record<string, string>> = { con: "com", cmo: "com", ocm: "com", comm: "com", vom: "com", xom: "com", nte: "net", ogr: "org" };

const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function isDisposable(domain: string): boolean {
  const parts = domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) if (DISPOSABLE_DOMAINS.has(parts.slice(i).join("."))) return true;
  return false;
}

function typoFix(domain: string): string | null {
  if (DOMAIN_TYPOS[domain]) return DOMAIN_TYPOS[domain]!;
  const dot = domain.lastIndexOf(".");
  const tld = domain.slice(dot + 1);
  if (TLD_TYPOS[tld]) return `${domain.slice(0, dot)}.${TLD_TYPOS[tld]}`;
  return null;
}

/** What an email to a reserved address records: it is skipped, never failed. */
export const RESERVED_DETAIL = "Reserved test address; nothing was sent";

/**
 * Reserved domains (RFC 2606 and RFC 6761) can never receive mail: example.org, example.com,
 * example.net and anything under .test, .example, .invalid or .localhost. Sample and test accounts
 * use them, so they are passed by checkEmail and then skipped instead of sent.
 */
export function isReservedAddress(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return /^example\.(org|com|net)$/.test(domain) || /(^|\.)(test|example|invalid|localhost)$/.test(domain);
}

/** Checks one address. On success returns it trimmed and lowercased. */
export function checkEmail(raw: unknown): EmailCheck {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const invalid = { ok: false as const, error: "Enter a valid email address." };
  if (!email || email.length > 254) return invalid;
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return invalid;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || !LOCAL_RE.test(local)) return invalid;
  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL_RE.test(l)) || !/^[a-z]{2,}$/.test(labels[labels.length - 1]!)) return invalid;

  if (isDisposable(domain)) return { ok: false, error: "Use a permanent email address, not a disposable one." };
  const fix = typoFix(domain);
  if (fix) {
    const suggestion = `${local}@${fix}`;
    return { ok: false, error: `Check the address: did you mean ${suggestion}?`, suggestion };
  }
  return { ok: true, email };
}
