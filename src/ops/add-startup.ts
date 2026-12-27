import { describeEmails, type EmailResult } from "./api";

/** Shown when the startup was created but its founder's invitation was not. */
export const INVITE_FAILED_AFTER_ADD = "Startup added, but the invitation failed. Use Invite founder on its card.";

export interface AddStartupForm {
  name: string;
  sector: string;
  email: string;
  founder: string;
}

export interface AddStartupOutcome {
  tone: "ok" | "error";
  text: string;
  /** True once the startup exists: the form is cleared so pressing Add again cannot make a second one. */
  added: boolean;
}

/**
 * Adds a startup and, when an email is given, invites its founder. The two steps fail differently:
 * if the startup was not created, nothing happened and the form keeps its values; if only the
 * invitation failed, the startup exists, so the outcome says so and the form is cleared.
 */
export async function addStartupAndInvite(
  form: AddStartupForm,
  steps: {
    addStartup: (name: string, sector: string) => Promise<string>;
    inviteFounder: (startupId: string, email: string, name: string) => Promise<EmailResult[]>;
  },
): Promise<AddStartupOutcome> {
  let startupId: string;
  try {
    startupId = await steps.addStartup(form.name, form.sector);
  } catch (e) {
    return { tone: "error", text: e instanceof Error ? e.message : "That did not work.", added: false };
  }
  if (!form.email.trim()) return { tone: "ok", text: "Startup added.", added: true };
  try {
    const emails = await steps.inviteFounder(startupId, form.email, form.founder);
    return { tone: "ok", text: `Startup added. Founder invited. ${describeEmails(emails)}`, added: true };
  } catch (e) {
    console.error("PAVE: startup added, but the founder invitation failed", e);
    return { tone: "error", text: INVITE_FAILED_AFTER_ADD, added: true };
  }
}
