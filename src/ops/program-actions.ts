// The Merstra admin's changes to a program: status, organisation and delete. Each one is asked
// first and sent only after the confirmation is accepted. No React here, so it can be tested.

import { adminUpdateProgram, deleteProgram, statusLabel, type ProgramStatus } from "./api";

export type ProgramAction =
  | { kind: "status"; status: ProgramStatus }
  | { kind: "tenant"; tenantId: string; tenantName: string }
  | { kind: "delete" };

export interface ProgramActionApi {
  update: (programId: string, changes: { status?: ProgramStatus; tenant_id?: string }) => Promise<void>;
  remove: (programId: string) => Promise<void>;
}

export const LIVE_API: ProgramActionApi = { update: adminUpdateProgram, remove: deleteProgram };

/** What the confirmation says for an action: a title naming the program, a body and the button. */
export function confirmCopy(
  action: ProgramAction,
  program: { name: string; status: string },
  fromTenant: string,
): { title: string; body: string; confirm: string; danger: boolean } {
  switch (action.kind) {
    case "status":
      return {
        title: `Change the status of “${program.name}”?`,
        body: `From ${statusLabel(program.status)} to ${statusLabel(action.status)}.`,
        confirm: "Change status",
        danger: false,
      };
    case "tenant":
      return {
        title: `Move “${program.name}” to ${action.tenantName}?`,
        body: `It moves from ${fromTenant} to ${action.tenantName}. Managers who do not belong to ${action.tenantName} lose access to it. A program with startups enrolled cannot be moved.`,
        confirm: "Move program",
        danger: false,
      };
    case "delete":
      return {
        title: `Delete “${program.name}”?`,
        body: "This permanently deletes the program with its enrollments, answers, evidence and scores. It cannot be undone.",
        confirm: "Delete permanently",
        danger: true,
      };
  }
}

/** Sends one confirmed action; resolves to the message shown afterwards. Throws the server's message. */
export async function sendProgramAction(programId: string, programName: string, action: ProgramAction, api: ProgramActionApi = LIVE_API): Promise<string> {
  switch (action.kind) {
    case "status":
      await api.update(programId, { status: action.status });
      return `“${programName}” is now ${statusLabel(action.status)}.`;
    case "tenant":
      await api.update(programId, { tenant_id: action.tenantId });
      return `“${programName}” moved to ${action.tenantName}.`;
    case "delete":
      await api.remove(programId);
      return `“${programName}” deleted.`;
  }
}
