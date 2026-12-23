import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

describe("customer admin navigation", () => {
  it("links to Cohort, Evidence gaps and Profiles, alongside Startups and Checkpoints", () => {
    const items = labels("customer_admin");
    for (const label of ["Cohort", "Evidence gaps", "Startups", "Checkpoints", "Profiles"]) expect(items).toContain(label);
    expect(findNavItem("customer_admin", "/manager")!.label).toBe("Cohort");
    expect(findNavItem("customer_admin", "/manager/evidence-gaps")!.label).toBe("Evidence gaps");
    expect(findNavItem("customer_admin", "/manager/profiles")!.label).toBe("Profiles");
  });
});

describe("every menu item is a page its role can open", () => {
  // The route guards in src/App.tsx: each <RequireRole roles={[...]} /> block and the paths inside it.
  const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
  const guarded = new Map<string, Set<string>>();
  for (const block of app.split(/<Route element=\{<RequireRole roles=\{/).slice(1)) {
    const roleList = /^\[([^\]]*)\]/.exec(block)?.[1];
    if (!roleList) continue; // PRIVACY_ROLES: /account/privacy is not a menu item.
    const roles = [...roleList.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
    const body = block.slice(0, block.indexOf("</Route>"));
    for (const m of body.matchAll(/path="([^"]+)"/g)) {
      const set = guarded.get(m[1]!) ?? new Set<string>();
      roles.forEach((r) => set.add(r));
      guarded.set(m[1]!, set);
    }
  }

  for (const role of Object.keys(NAV) as (keyof typeof NAV)[]) {
    it(`for a ${role}`, () => {
      for (const item of NAV[role].flatMap((s) => s.items)) {
        expect(guarded.get(item.href)?.has(role), `${role}: ${item.href}`).toBe(true);
      }
    });
  }

  it("includes a real page for the founder's Evidence item", () => {
    expect(guarded.get("/founder/evidence")?.has("founder")).toBe(true);
  });
});
