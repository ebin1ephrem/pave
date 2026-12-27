import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROOF_ONLY_LINE } from "./config";

// Decision 12 (22 Dec 2026): proof is required from Stage 4; Stages 2 and 3 are answered in
// writing. No public wording may say that every stage is backed by proof.
const BANNED = [/every stage is backed by (proof|evidence)/i, /backed by (proof|evidence)/i, /proof (at|for) every stage/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name.startsWith(".env")) return []; // never read env files
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** The public content: the site, the sign-in panel, the HTML head and everything served from public/. */
const PUBLIC_FILES = [
  ...files("src/site").filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f)),
  "src/pages/sign-in.tsx",
  "index.html",
  ...files("public").filter((f) => /\.(xml|txt|webmanifest|html|json|svg)$/.test(f)),
];

describe("public wording about proof", () => {
  it("never says that every stage is backed by proof", () => {
    const hits = PUBLIC_FILES.flatMap((f) => {
      const text = readFileSync(f, "utf8");
      return BANNED.filter((re) => re.test(text)).map((re) => `${f}: ${re}`);
    });
    expect(hits).toEqual([]);
  });

  it("states the plain rule without stage numbers", () => {
    expect(PROOF_ONLY_LINE).toBe("Early stages are answered in writing. Later stages need attached proof that a program manager can open.");
    expect(PROOF_ONLY_LINE).not.toMatch(/stage\s+\d/i);
  });
});
