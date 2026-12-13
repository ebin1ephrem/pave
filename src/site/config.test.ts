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
    if (SKIP.has(name)) continue;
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

  it("is written nowhere in the source except src/site/config.ts", () => {
    const address = (SITE.contactEmail ?? "").toLowerCase();
    const found = ["src", "public", "supabase/functions", "framework", "docs", "index.html"]
      .flatMap((p) => {
        const path = join(ROOT, p);
        try {
          return statSync(path).isDirectory() ? files(path) : [path];
        } catch {
          return [];
        }
      })
      .filter((f) => readFileSync(f, "utf8").toLowerCase().includes(address))
      .map((f) => relative(ROOT, f).split(sep).join("/"));
    expect(found).toEqual(["src/site/config.ts"]);
  });
});
