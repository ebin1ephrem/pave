// The "Invite founder" form on a startup's card: what it keeps and where focus goes after sending.

export interface InviteFields {
  email: string;
  name: string;
}

/**
 * After a successful invite the fields are cleared (the form closes, so focus returns to the
 * "Invite founder" button); after a failure what was typed is kept and focus goes to the email,
 * so it can be corrected and sent again.
 */
export function afterInvite(ok: boolean, typed: InviteFields): { fields: InviteFields; focus: "invite-button" | "email" } {
  return ok ? { fields: { email: "", name: "" }, focus: "invite-button" } : { fields: { ...typed }, focus: "email" };
}
