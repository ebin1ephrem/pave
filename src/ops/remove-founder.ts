// Remove founder on the Startups page: who may use it, and every sentence it shows.
// The database (public.remove_founder) checks the same rules again.

import type { Role } from "@/auth/session";
import { MAX_FOUNDERS_PER_STARTUP } from "../../supabase/functions/_shared/founders";

/** Program managers and customer admins, signed in for real (not a Merstra admin's preview). */
export function canRemoveFounders(user: { role: Role | null; preview: boolean } | null | undefined): boolean {
  return !!user && !user.preview && (user.role === "manager" || user.role === "customer_admin");
}

/** Why Remove is off, or null when it can be used: a startup always keeps one founder. */
export function removeBlockedReason(founderCount: number): string | null {
  return founderCount <= 1 ? "The only founder cannot be removed. Invite another founder first." : null;
}

/** The line above the founder list, showing the places left under the cap. */
export function founderPlaces(founderCount: number): string {
  const free = Math.max(0, MAX_FOUNDERS_PER_STARTUP - founderCount);
  return `${founderCount} of ${MAX_FOUNDERS_PER_STARTUP} founder places used${free ? `, ${free} free` : ", none free"}.`;
}

/** The person as the confirmation names them: their name, else their address. */
export function founderLabel(founder: { name: string; email: string | null }): string {
  return founder.name.trim() || founder.email || "this founder";
}

/** What the confirmation says will happen. */
export function removeConfirmText(founder: { name: string; email: string | null }, startupName: string): string {
  return (
    `Remove ${founderLabel(founder)} from ${startupName}? They lose access to this startup only. ` +
    `The answers, evidence and scores they added stay with the startup, and you can invite them again at any time.`
  );
}

/** The result line after a removal; `left` is the number of founders the server reports. */
export function removeResultText(founder: { name: string; email: string | null }, left: number): string {
  return `${founderLabel(founder)} was removed. ${founderPlaces(left)}`;
}
