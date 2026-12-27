import { describe, expect, it } from "vitest";
import { overviewState } from "./overview-state";

const base = { enrollment: "ready" as const, loadingProfile: false, profileFailed: false, hasProfile: false };

describe("overviewState", () => {
  it("shows the error when the enrollment failed, even while the profile flag still says loading", () => {
    // The old screen checked "loading" first and so showed Loading… for ever here.
    expect(overviewState({ ...base, enrollment: "error", loadingProfile: true })).toBe("error");
  });
  it("shows the error when the profile failed", () => {
    expect(overviewState({ ...base, profileFailed: true })).toBe("error");
  });
  it("loads, then shows the profile or the empty state", () => {
    expect(overviewState({ ...base, enrollment: "loading" })).toBe("loading");
    expect(overviewState({ ...base, loadingProfile: true })).toBe("loading");
    expect(overviewState({ ...base, hasProfile: true })).toBe("profile");
    expect(overviewState(base)).toBe("empty");
  });
});
