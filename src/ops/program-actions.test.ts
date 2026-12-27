import { describe, expect, it, vi } from "vitest";
import { confirmCopy, sendProgramAction, type ProgramActionApi } from "./program-actions";

const program = { name: "Spring Cohort", status: "active" };
const api = () => ({ update: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) }) satisfies ProgramActionApi;

describe("the Merstra admin's program changes", () => {
  it("sends a status change through admin_update_program", async () => {
    const a = api();
    expect(await sendProgramAction("p1", program.name, { kind: "status", status: "archived" }, a)).toBe("“Spring Cohort” is now Archived.");
    expect(a.update).toHaveBeenCalledWith("p1", { status: "archived" });
    expect(a.remove).not.toHaveBeenCalled();
  });

  it("sends an organisation change through admin_update_program", async () => {
    const a = api();
    await sendProgramAction("p1", program.name, { kind: "tenant", tenantId: "t2", tenantName: "North Hub" }, a);
    expect(a.update).toHaveBeenCalledWith("p1", { tenant_id: "t2" });
  });

  it("sends a delete through the delete path only", async () => {
    const a = api();
    expect(await sendProgramAction("p1", program.name, { kind: "delete" }, a)).toBe("“Spring Cohort” deleted.");
    expect(a.remove).toHaveBeenCalledWith("p1");
    expect(a.update).not.toHaveBeenCalled();
  });

  it("passes on the server's own message when it refuses", async () => {
    const refused = "This program has 2 stored profiles. A Merstra admin must delete them on the Profiles page before the program can be deleted.";
    const a = { update: vi.fn(), remove: vi.fn(async () => { throw new Error(refused); }) };
    await expect(sendProgramAction("p1", program.name, { kind: "delete" }, a)).rejects.toThrow(refused);
  });

  it("names the program in every confirmation; the delete says it cannot be undone", () => {
    const del = confirmCopy({ kind: "delete" }, program, "South Hub");
    expect(del.title).toBe("Delete “Spring Cohort”?");
    expect(del.body).toContain("It cannot be undone.");
    expect(del.danger).toBe(true);
    expect(confirmCopy({ kind: "status", status: "completed" }, program, "South Hub")).toMatchObject({ title: "Change the status of “Spring Cohort”?", body: "From Active to Completed." });
    const move = confirmCopy({ kind: "tenant", tenantId: "t2", tenantName: "North Hub" }, program, "South Hub");
    expect(move.title).toBe("Move “Spring Cohort” to North Hub?");
    expect(move.body).toContain("from South Hub to North Hub");
  });
});
