import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StoredOverride } from "./compute";
import { overrideHint } from "./override-hint";

describe("the line beside a disabled Save override", () => {
  it("shows only while the chosen stage is the one in force", () => {
    expect(overrideHint(3, { finalStage: 3, override: null })).toBe("Choose a stage different from the system score.");
    expect(overrideHint(4, { finalStage: 3, override: null })).toBeNull();
  });

  it("names the override when one is in place, since the button compares with that", () => {
    const override = { manager_stage: 5 } as StoredOverride;
    expect(overrideHint(5, { finalStage: 5, override })).toBe("Choose a stage different from the current override.");
    expect(overrideHint(3, { finalStage: 5, override })).toBeNull();
  });

  it("is on the form, and the button's rule is unchanged", () => {
    const page = readFileSync("src/pages/manager/startup-detail.tsx", "utf8");
    expect(page).toContain("const hint = overrideHint(Number(stage), result);");
    expect(page).toContain("disabled={busy || short || Number(stage) === result.finalStage}");
  });
});
