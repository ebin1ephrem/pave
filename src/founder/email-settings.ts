// The founder's email settings: one switch, for reminder emails. Invitations, evidence requests
// and "checkpoint opened" emails always go out, so they have no switch.
// The database functions act for the signed-in caller only (get_email_preferences,
// set_reminder_preference). Nothing is stored on the device.

import { supabase } from "@/lib/supabase";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => supabase.rpc(fn, args);

export const REMINDERS_LABEL = "Reminder emails";
export const REMINDERS_HINT =
  "Emails 7 days and 3 days before a checkpoint is due, and once when it is overdue. Invitations and other messages about your assessment always arrive.";

/** Whether the signed-in person gets reminder emails (true when they never changed it). */
export async function loadReminderPreference(call: Rpc = rpc): Promise<boolean> {
  const { data, error } = await call("get_email_preferences");
  if (error) throw new Error("Your email settings could not be loaded. Reload the page to try again.");
  const row = Array.isArray(data) ? (data[0] as { reminders?: unknown } | undefined) : undefined;
  return row?.reminders !== false;
}

/** Turns the signed-in person's reminder emails on or off; returns the saved value. */
export async function saveReminderPreference(on: boolean, call: Rpc = rpc): Promise<boolean> {
  const { data, error } = await call("set_reminder_preference", { _on: on });
  if (error) throw new Error("That change was not saved. Try again.");
  return data !== false;
}

/** The line shown after a change. */
export function savedText(on: boolean): string {
  return on ? "Saved. You will get reminder emails." : "Saved. You will no longer get reminder emails. Invitations and other messages still arrive.";
}
