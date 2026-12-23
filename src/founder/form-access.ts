// Who can change the six-step form, and what its header says. A founder writes while the window
// is open; a manager or customer admin writes on the founder's behalf; a Merstra admin only reads
// (the database refuses their answers, evidence, comments and submissions).

export const ADMIN_READ_ONLY = "You are viewing this as a Merstra admin. A Merstra admin can read these answers but not edit them.";
export const ADMIN_SUBMITTED = "This checkpoint has been submitted and is locked. A program manager can reopen it.";

export interface FormAccessInput {
  /** Opened from the manager area (/manager/startups/:id/assessment/:type). */
  asManager: boolean;
  /** asManager, and the person is a Merstra admin. */
  adminView: boolean;
  submitted: boolean;
  /** Founders only: whether the manager has the checkpoint's window open. Ignored for others. */
  windowOpen: boolean;
}

export interface FormAccess {
  /** Nothing can be changed: no answers, no evidence, no Submit, no save status. */
  locked: boolean;
  /** The badge shown in place of the save status while locked. */
  badge: "Submitted" | "Closed" | "Read only" | null;
  description: string;
  canComment: boolean;
}

export function formAccess({ asManager, adminView, submitted, windowOpen }: FormAccessInput): FormAccess {
  const open = asManager || windowOpen;
  const locked = submitted || !open || adminView;
  const badge = !locked ? null : submitted ? "Submitted" : adminView ? "Read only" : "Closed";
  const description = submitted
    ? adminView
      ? ADMIN_SUBMITTED
      : asManager
        ? "This checkpoint has been submitted and is locked. Reopen it from the Startups page to change it."
        : "This checkpoint has been submitted and is locked. Only your program manager can reopen it."
    : adminView
      ? ADMIN_READ_ONLY
      : !open
        ? "This checkpoint is not open. Your program manager opens and closes each checkpoint; you can read your answers but not change them."
        : asManager
          ? "You are filling this in on the founder's behalf. Everything you enter is marked as entered by a manager."
          : "Pick the option that describes where you are today. Stages 2 and 3 are answered in writing. From Stage 4 an attached proof is required. You can leave and come back; everything saves as you go.";
  return { locked, badge, description, canComment: !adminView };
}
