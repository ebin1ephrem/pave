import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProgramRow } from "@/ops/api";
import type { ProgramAction } from "@/ops/program-actions";
import { AdminProgramControls } from "./admin-program-controls";

const PROGRAM: ProgramRow = { id: "p1", name: "Spring Cohort", start_date: "2027-01-01", end_date: "2027-06-30", sector_tags: ["agritech"], status: "active", managers: [] };
const TENANTS = [{ id: "t1", name: "South Hub" }, { id: "t2", name: "North Hub" }];

function render(initialPending: ProgramAction | null = null) {
  const api = { update: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
  const html = renderToStaticMarkup(
    <AdminProgramControls program={PROGRAM} tenantId="t1" tenants={TENANTS} onDone={() => undefined} api={api} initialPending={initialPending} />,
  );
  return { html, api };
}
const button = (html: string, text: string) => new RegExp(`<button[^>]*>${text}</button>`).exec(html)?.[0] ?? "";

describe("Merstra admin program controls", () => {
  it("offers status, organisation and delete, each with a visible label", () => {
    const { html } = render();
    expect(html).toMatch(/<label[^>]*for="[^"]+-status"[^>]*>Status<\/label>/);
    expect(html).toMatch(/<label[^>]*for="[^"]+-tenant"[^>]*>Organisation<\/label>/);
    for (const s of ["Draft", "Active", "Completed", "Archived"]) expect(html).toContain(`>${s}</option>`);
    expect(html).toContain(">South Hub (current)</option>");
    expect(html).toContain(">North Hub</option>");
    expect(button(html, "Delete program")).not.toBe("");
  });

  it("keeps Change status and Move program off until something different is chosen", () => {
    const { html } = render();
    expect(button(html, "Change status")).toMatch(/disabled=""/);
    expect(button(html, "Move program")).toMatch(/disabled=""/);
    expect(button(html, "Delete program")).not.toMatch(/disabled=""/);
  });

  it("shows no confirmation and sends nothing until a button asks", () => {
    const { html, api } = render();
    expect(html).not.toContain('role="alertdialog"');
    expect(api.update).not.toHaveBeenCalled();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("asks before a delete: an alert dialog naming the program, saying it cannot be undone, nothing sent yet", () => {
    const { html, api } = render({ kind: "delete" });
    const id = /role="alertdialog" aria-modal="true" aria-labelledby="([^"]+)" aria-describedby="([^"]+)"/.exec(html);
    expect(id).not.toBeNull();
    expect(html).toMatch(new RegExp(`id="${id![1]}"[^>]*>Delete “Spring Cohort”\\?<`));
    expect(html).toContain("It cannot be undone.");
    expect(button(html, "Cancel")).not.toBe("");
    expect(button(html, "Delete permanently")).not.toBe("");
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("asks before a status or organisation change, and sends nothing while asking", () => {
    for (const action of [{ kind: "status", status: "archived" }, { kind: "tenant", tenantId: "t2", tenantName: "North Hub" }] as ProgramAction[]) {
      const { html, api } = render(action);
      expect(html).toContain('role="alertdialog"');
      expect(html).toContain("Spring Cohort");
      expect(api.update).not.toHaveBeenCalled();
    }
  });

  it("sends only from the confirmation's own button", () => {
    const src = readFileSync("src/components/programs/admin-program-controls.tsx", "utf8");
    expect(src.match(/sendProgramAction\(/g)).toHaveLength(1);
    // The three buttons only ask.
    expect(src).toContain('onClick={() => ask({ kind: "status", status })}');
    expect(src).toContain('onClick={() => ask({ kind: "delete" })}');
    expect(src).toContain("onConfirm={() => void onConfirm()}");
  });

  it("appears on the admin page for the Merstra admin only, and never on the customer admin's page", () => {
    const admin = readFileSync("src/pages/admin/programs.tsx", "utf8");
    expect(admin).toMatch(/\{isSuperAdmin \? \(\s*<AdminProgramControls/);
    const customer = readFileSync("src/pages/customer/programs.tsx", "utf8");
    expect(customer).not.toMatch(/AdminProgramControls|adminUpdateProgram|deleteProgram|admin_update_program/);
  });
});
