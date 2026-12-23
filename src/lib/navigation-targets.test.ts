import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_HOME } from "@/auth/session";

/**
 * Open-redirect guard. No navigation in the app takes its target from the URL or from user input:
 * every navigate(), <Navigate to> and redirect() goes to a fixed internal path, and no page reads a
 * "next"/"redirect"/"returnTo" style parameter. These tests keep it that way. If a page ever needs
 * to return the user somewhere after sign-in, accept only a same-origin path that starts with a
 * single "/" (not "//" or "/\"), contains no tab, newline or backslash, and fall back to the role's
 * home page otherwise; then extend these lists with a test of that check.
 */

const ROOT = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
const SOURCES = files(ROOT).map((path) => ({ path: relative(ROOT, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") }));

// Navigation targets that are internal by construction: a literal path, a template that starts with
// "/", the role's home page, or a local variable that is itself set from fixed paths (listed below).
const INTERNAL = /^(["'`]\/|ROLE_HOME[[.]|user\.role \? ROLE_HOME\[|listPath\b|home\b)/;
const KNOWN_VARIABLES: Record<string, string[]> = {
  // form.tsx: const listPath = asManager ? "/manager/startups" : "/founder/assessment";
  //           const home = asManager ? "/manager/startups" : "/founder";
  "pages/founder/form.tsx": ["listPath", "home"],
};

describe("navigation never goes to a path taken from the URL or user input", () => {
  it("every role's home page is an internal path", () => {
    for (const path of Object.values(ROLE_HOME)) expect(path).toMatch(/^\/[a-z]/);
  });

  it("every navigate(), <Navigate to> and redirect() target is a fixed internal path", () => {
    const found: string[] = [];
    for (const { path, text } of SOURCES) {
      for (const m of text.matchAll(/\b(?:navigate|redirect)\(\s*([^,)]+)|<Navigate\s+to=\{\s*([^}]+)\}/g)) {
        const target = (m[1] ?? m[2] ?? "").trim();
        const variable = /^(\w+)\b/.exec(target)?.[1];
        const ok = INTERNAL.test(target) && (!variable || variable === "ROLE_HOME" || variable === "user" || (KNOWN_VARIABLES[path] ?? []).includes(variable));
        if (!ok) found.push(`${path}: ${target}`);
      }
      for (const m of text.matchAll(/<Navigate\s+to="([^"]*)"/g)) if (!m[1]!.startsWith("/")) found.push(`${path}: ${m[1]}`);
    }
    expect(found).toEqual([]);
  });

  it("reads only known query parameters, none of which is a redirect target", () => {
    const keys = new Set<string>();
    for (const { text } of SOURCES) for (const m of text.matchAll(/\bparams\.get\(\s*["'](\w+)["']/g)) keys.add(m[1]!);
    // checkpoint: startup detail, checked against the known checkpoint types; interest: the demo form's
    // preset message. utm_* keys are read through UTM_KEYS and only sent with a demo request.
    expect([...keys].sort()).toEqual(["checkpoint", "interest"]);
    const redirectish = SOURCES.filter(({ text }) => /["'`](next|redirect|redirectTo|redirect_to|returnTo|return_to|returnUrl|continue)["'`]/.test(text) && /searchParams|useSearchParams|URLSearchParams|location\.search/.test(text));
    expect(redirectish.map((s) => s.path)).toEqual([]);
  });
});
