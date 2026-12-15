import { describe, expect, it } from "vitest";
import { FileText } from "lucide-react";
import { findNavItem, NAV } from "./nav";

const labels = (role: keyof typeof NAV) => NAV[role].flatMap((s) => s.items.map((i) => i.label));

describe("Merstra admin navigation", () => {
  it("links to Profiles next to Cohort and Evidence gaps, since only a Merstra admin can delete stored profiles", () => {
    const platform = labels("merstra_admin");
    const at = platform.indexOf("Evidence gaps");
    expect(platform.slice(at - 1, at + 2)).toEqual(["Cohort", "Evidence gaps", "Profiles"]);
    const item = findNavItem("merstra_admin", "/manager/profiles")!;
    expect(item.label).toBe("Profiles");
    expect(item.icon).toBe(FileText);
  });

  it("uses the same page and icon as the manager's Profiles link", () => {
    expect(findNavItem("merstra_admin", "/manager/profiles")!.icon).toBe(findNavItem("manager", "/manager/profiles")!.icon);
  });
});
