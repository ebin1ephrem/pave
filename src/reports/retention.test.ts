import { describe, expect, it } from "vitest";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { emailUsSentence } from "@/site/config";
import { canDeleteProfiles, deletedOne, profilesBlock, reportInsert, versionLabel } from "./retention";

// docs/version-retention-spec.md section 3: profiles are never lost.

describe("a stored profile carries its framework version", () => {
  it("puts the framework version on every report row it inserts", () => {
    const row = reportInsert({
      code: "VPP-2026-AAAAAA",
      kind: "startup",
      programId: "p",
      enrollmentId: "e",
      type: "benchmark",
      storagePath: "p/e/VPP-2026-AAAAAA.pdf",
      fileName: "VPP A Benchmark VPP-2026-AAAAAA.pdf",
    });
    expect(row).toEqual({
      code: "VPP-2026-AAAAAA",
      kind: "startup",
      program_id: "p",
      enrollment_id: "e",
      checkpoint_type: "benchmark",
      storage_path: "p/e/VPP-2026-AAAAAA.pdf",
      file_name: "VPP A Benchmark VPP-2026-AAAAAA.pdf",
      framework_version: FRAMEWORK_VERSION,
    });
    expect(FRAMEWORK_VERSION).toMatch(/^[0-9]+(\.[0-9]+)*$/);
  });

  it("labels a version the way the PDF footer and the Profiles page show it", () => {
    expect(versionLabel("1.1")).toBe("VPAF 1.1");
    expect(versionLabel("1")).toBe("VPAF 1");
  });
});

describe("only a Merstra admin deletes stored profiles", () => {
  it("allows the Merstra admin and nobody else", () => {
    expect(canDeleteProfiles("merstra_admin")).toBe(true);
    for (const role of ["customer_admin", "manager", "founder", null, undefined] as const) expect(canDeleteProfiles(role)).toBe(false);
  });

  it("reports a refused delete instead of claiming success (RLS refuses by matching no rows)", () => {
    expect(() => deletedOne([{ id: "r1" }], "VPP-2026-AAAAAA")).not.toThrow();
    expect(() => deletedOne([], "VPP-2026-AAAAAA")).toThrow("Report VPP-2026-AAAAAA was not deleted. Only a Merstra admin can delete stored profiles.");
    expect(() => deletedOne(null, "VPP-2026-AAAAAA")).toThrow(/was not deleted/);
  });
});

describe("a startup with stored profiles cannot be deleted", () => {
  it("says why and who can clear the way, before anything is removed", () => {
    expect(profilesBlock(0)).toBeNull();
    expect(profilesBlock(1)).toBe(
      `This startup has 1 stored profile. A Merstra admin must delete it on the Profiles page before the startup can be deleted. Nothing was deleted. ${emailUsSentence()}`.trimEnd(),
    );
    expect(profilesBlock(3)).toBe(
      `This startup has 3 stored profiles. A Merstra admin must delete them on the Profiles page before the startup can be deleted. Nothing was deleted. ${emailUsSentence()}`.trimEnd(),
    );
  });
});
