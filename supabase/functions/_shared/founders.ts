// Rules for adding founders to a startup, shared by the browser and the "pave" server function.
// No imports, so the web app can use it too. The database enforces the cap again
// (public.startup_members_cap), so two people adding at once cannot pass it.

/** Every founder has their own account; a startup has at most this many. */
export const MAX_FOUNDERS_PER_STARTUP = 5;

export const FOUNDER_LIMIT_MESSAGE = `A startup can have at most ${MAX_FOUNDERS_PER_STARTUP} founders.`;

/** Local parts that usually belong to a mailbox several people read, not to one person. */
export const SHARED_MAILBOX_NAMES: readonly string[] = [
  "info", "team", "hello", "contact", "admin", "office", "support", "sales", "mail", "hr",
];

export const SHARED_MAILBOX_WARNING =
  "This looks like a shared mailbox. Each founder needs their own address, because the invitation signs in whoever opens it.";

/** True for info@, team@ and the rest of SHARED_MAILBOX_NAMES, ignoring case and a +tag. */
export function isSharedMailbox(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at <= 0) return false;
  const local = email.slice(0, at).trim().toLowerCase().split("+")[0] ?? "";
  return SHARED_MAILBOX_NAMES.includes(local);
}

/** Null when one more founder fits, else the message to show. */
export function founderLimitError(currentCount: number): string | null {
  return currentCount >= MAX_FOUNDERS_PER_STARTUP ? FOUNDER_LIMIT_MESSAGE : null;
}
