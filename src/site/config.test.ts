import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE, contactFor } from "./config";
import { failureMessage } from "./demo-request";

const ROOT = join(__dirname, "..", "..");
const SKIP = new Set(["node_modules", "dist", ".git", ".temp"]);

function files(dir: string): string[] {
  let out: string[] = [];
  for (const name of readdirSync(dir)) {
    // Never read environment files (they may hold secrets).
    if (SKIP.has(name) || name.startsWith(".env")) continue;
    const path = join(dir, name);
    out = statSync(path).isDirectory() ? out.concat(files(path)) : out.concat(path);
  }
  return out;
}

describe("contact email", () => {
  it("is set", () => {
    expect(SITE.contactEmail).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/);
  });

  it("is used for general and partnership enquiries while no partnerships inbox is set", () => {
    expect(contactFor("general")).toBe(SITE.contactEmail);
    expect(contactFor("partnerships")).toBe(SITE.partnershipsEmail ?? SITE.contactEmail);
  });

  it("is named in the demo form's failure message", () => {
    expect(failureMessage().email).toBe(SITE.contactEmail);
  });

  it("is hello@getpave.si, the one public address, also for partnerships and privacy", () => {
    expect(SITE.contactEmail).toBe("hello@getpave.si");
    expect(SITE.privacyEmail).toBe("hello@getpave.si");
    expect(contactFor("partnerships")).toBe("hello@getpave.si");
  });

  it("is written nowhere in the site and app source except src/site/config.ts", () => {
    // The server functions (which cannot import the site's config) and the docs may name it.
    const address = (SITE.contactEmail ?? "").toLowerCase();
    const found = inFiles(["src", "public", "index.html"], (text) => text.toLowerCase().includes(address));
    // The server's error pages stand alone, so they carry it too; error-pages.test.ts holds them to the config.
    const standalone = ["403", "500", "503"].map((c) => `public/errors/${c}.html`);
    expect(found.sort()).toEqual([...standalone, "src/site/config.test.ts", "src/site/config.ts"]);
  });

  it("replaces the old addresses everywhere: no personal address and no Merstra mailbox is published", () => {
    const found = inFiles(["src", "public", "supabase", "framework", "docs", "index.html"], (text) => /gangot?hri@|hello@merstra\.com/i.test(text));
    expect(found).toEqual([]);
  });
});

/** Repo-relative paths, under the given roots, of files whose text passes `test`. */
function inFiles(roots: string[], test: (text: string) => boolean): string[] {
  return roots
    .flatMap((p) => {
      const path = join(ROOT, p);
      try {
        return statSync(path).isDirectory() ? files(path) : [path];
      } catch {
        return [];
      }
    })
    .filter((f) => !/\.(woff2?|ttf|png|jpe?g|pdf)$/i.test(f) && test(readFileSync(f, "utf8")))
    .map((f) => relative(ROOT, f).split(sep).join("/"));
}
