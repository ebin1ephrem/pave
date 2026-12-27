import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// public/.htaccess ships with the site: the legacy redirects, the single-page fallback and the
// security headers (docs/security-headers.md).
const file = readFileSync(resolve(process.cwd(), "public/.htaccess"), "utf8");
const lines = file.split(/\r?\n/).map((l) => l.trim());

/** `Header always set <Name> "<value>"` lines inside <IfModule mod_headers.c>. */
const headersBlock = /<IfModule mod_headers\.c>([\s\S]*?)<\/IfModule>/.exec(file)?.[1] ?? "";
const headers = new Map(
  [...headersBlock.matchAll(/^\s*Header always set ([A-Za-z-]+) "([^"]*)"\s*$/gm)].map((m) => [m[1]!.toLowerCase(), m[2]!]),
);

// Every rewrite line the file had before the headers were added, as the first 16 hex characters of
// the SHA-256 of the trimmed line. Fingerprints, not the rules themselves: the legacy paths may not
// appear anywhere but .htaccess (see CLAUDE.md). To add a rule on purpose, add its fingerprint here.
const EXISTING_RULES = [
  "e5c0a1388a393ba0", "6b14b0a778988979", "76d4f60a64a84ff6", "4b4a8f094f52e7c4", "23ca1da9f03f711d",
  "f80e017f344fef17", "cc08ff19bba4fd19", "0f0b01defd9b51d6", "e5be1b998ff2f351", "f857f1dbf7378e9c",
  "3a16ab76ddae45d6", "6eed90f491257a57", "b5b1917e1b28ecae", "06014d6c2b947d95", "e7dfa2d3a60595df",
  "e31ba33863e1f4a8", "7c3571906c153ffb", "64661260a7255f03", "a846c4075ff63345", "6fb2eb23ec3f871a",
  "8c57bc71f0be8993", "b42f364ae19ceb07", "6daf3774ea6bb500", "104a6c6fec2321f9", "28ef33e10ce2b656",
  "51333941ac3ea694", "9a740776bda32e79",
];
const fingerprint = (line: string) => createHash("sha256").update(line).digest("hex").slice(0, 16);

describe("public/.htaccess security headers", () => {
  it("sets each header with `always set`, inside <IfModule mod_headers.c>", () => {
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=(), payment=()");
    expect(headers.get("strict-transport-security")).toBe("max-age=604800");
  });

  it("keeps HSTS to one week, with no includeSubDomains or preload", () => {
    expect(headers.get("strict-transport-security")).not.toMatch(/includeSubDomains|preload/i);
  });

  it("sends the content security policy as report-only, never enforcing", () => {
    expect(headers.has("content-security-policy-report-only")).toBe(true);
    expect(headers.has("content-security-policy")).toBe(false);
    expect(file).not.toMatch(/Header\s+\w+\s+(set|add|append)\s+Content-Security-Policy\s/i);
  });

  it("allows only the origins the app uses", () => {
    const csp = Object.fromEntries(
      headers
        .get("content-security-policy-report-only")!
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .map(([name, ...values]) => [name!, values]),
    );
    expect(csp["default-src"]).toEqual(["'self'"]);
    // Google Analytics, loaded only after Accept: the tag host, and the collection hosts below.
    expect(csp["script-src"]).toEqual(["'self'", "https://challenges.cloudflare.com", "https://www.googletagmanager.com"]);
    // Turnstile, and the evidence preview (a signed Storage URL in an iframe).
    expect(csp["frame-src"]).toEqual(["https://challenges.cloudflare.com", "https://*.supabase.co"]);
    expect(csp["connect-src"]).toEqual(["'self'", "https://*.supabase.co", "https://*.google-analytics.com", "https://*.analytics.google.com"]);
    expect(csp["img-src"]).toEqual(["'self'", "data:", "https://*.supabase.co", "https://*.google-analytics.com", "https://www.googletagmanager.com"]);
    expect(csp["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp["font-src"]).toEqual(["'self'"]);
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(JSON.stringify(csp)).not.toContain("unsafe-eval");
  });

  it("names no Supabase project and holds no key in any header value", () => {
    for (const [name, value] of headers) {
      // Only the wildcard host: never a project's own address.
      for (const host of value.match(/[A-Za-z0-9*.-]+\.supabase\.(co|in)/g) ?? []) expect(host, name).toBe("*.supabase.co");
      expect(value, name).not.toMatch(/sb_(publishable|secret)_|eyJ[A-Za-z0-9_-]{10,}|service_role|apikey/i);
    }
  });
});

describe("public/.htaccess rewrite rules", () => {
  it("keeps every legacy redirect and the single-page fallback", () => {
    const now = new Set(lines.filter((l) => /^Rewrite(Rule|Cond|Engine|Base)\b/.test(l)).map(fingerprint));
    for (const f of EXISTING_RULES) expect(now.has(f), `rewrite line ${f} is missing or was changed`).toBe(true);
  });

  it("still ends with the single-page fallback, after every redirect", () => {
    const rules = lines.filter((l) => l.startsWith("RewriteRule "));
    expect(rules.at(-1)).toBe("RewriteRule . /index.html [L]");
    expect(file.indexOf("<IfModule mod_rewrite.c>")).toBeLessThan(file.indexOf("RewriteRule . /index.html [L]"));
  });
});
