import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { needsProof, PROOF_FROM_STAGE, PROOF_RULE } from "./proof-rule";

describe("the proof rule used by the screen counts", () => {
  it("requires proof from Stage 4 only", () => {
    expect(PROOF_FROM_STAGE).toBe(4);
    expect([null, undefined, 1, 2, 3].map(needsProof)).toEqual([false, false, false, false, false]);
    expect([4, 5, 9].map(needsProof)).toEqual([true, true, true]);
  });

  it("agrees with the scoring engine: a written answer covers Stages 2 and 3, never Stage 4", () => {
    const engine = readFileSync("src/scoring/engine.ts", "utf8");
    expect(engine).toContain("return stage >= 2 && stage <= 3 && claims.some((c) => c.stage >= stage && c.narrated);");
  });

  it("is the sentence the founder form, overview and Evidence gaps page show", () => {
    expect(PROOF_RULE).toBe("Stages 2 and 3 are answered in writing. From Stage 4 an attached proof is required.");
    for (const f of ["src/founder/form-access.ts", "src/pages/founder/form.tsx", "src/pages/founder/overview.tsx", "src/pages/manager/startup-detail.tsx"]) {
      expect(readFileSync(f, "utf8"), f).toContain("PROOF_RULE");
    }
    expect(readFileSync("src/pages/manager/gaps.tsx", "utf8")).toContain(PROOF_RULE);
    expect(readFileSync("src/pages/manager/gaps.tsx", "utf8")).not.toContain("above Stage 1");
  });
});
