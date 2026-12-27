// Linking imported founders to their startups, and holding or releasing their invitations.
// Decides what happens to each founder; the pave function does the database work.
// Plain TypeScript with no Deno globals, so Vitest can test it.

import { checkEmail, isReservedAddress, RESERVED_DETAIL } from "./email-check.ts";

/** Founders per link_founders call, and invitations per release_invites call. Keeps each call well inside the function's time limit. */
export const MAX_FOUNDERS_PER_CALL = 50;
export const HELD_DETAIL = "Held until a manager sends invites";
export const REPLACED_DETAIL = "Replaced by a direct invitation";

export interface FounderInput {
  line: number;
  startup_id: string;
  email: string;
  full_name: string;
}

/** What to do with one founder: refuse the row, or link them and record the invitation as held, queued (send now) or skipped. */
export type FounderPlan =
  | { line: number; startup_id: string; refused: string }
  | { line: number; startup_id: string; email: string; full_name: string; initial: "held" | "queued" | "skipped"; detail: string | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the founders list of a link_founders call. Refuses the whole call when it is not a list or is too long. */
export function readFounderBatch(raw: unknown): { founders: FounderInput[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: "Send at least one founder." };
  if (raw.length > MAX_FOUNDERS_PER_CALL) return { error: `Send at most ${MAX_FOUNDERS_PER_CALL} founders per call.` };
  return {
    founders: raw.map((r, i) => {
      const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim() : "");
      return {
        line: typeof o.line === "number" && Number.isInteger(o.line) ? o.line : i + 1,
        startup_id: str("startup_id"),
        email: str("email"),
        full_name: str("full_name").slice(0, 200),
      };
    }),
  };
}

/**
 * Plans each founder of a batch. The server's email check runs on every address; the same address
 * twice in one batch is refused the second time. Reserved test addresses are linked but their
 * invitation is skipped at once, whether invites are held or not, so they never show as failed.
 */
export function planFounders(founders: FounderInput[], hold: boolean): FounderPlan[] {
  const seen = new Set<string>();
  return founders.map((f) => {
    const base = { line: f.line, startup_id: f.startup_id };
    if (!UUID_RE.test(f.startup_id)) return { ...base, refused: "The startup for this row was not created." };
    const checked = checkEmail(f.email);
    if (!checked.ok) return { ...base, refused: checked.error };
    if (seen.has(checked.email)) return { ...base, refused: "The same founder email is on an earlier row." };
    seen.add(checked.email);
    const linked = { ...base, email: checked.email, full_name: f.full_name };
    if (isReservedAddress(checked.email)) return { ...linked, initial: "skipped", detail: RESERVED_DETAIL };
    return hold ? { ...linked, initial: "held", detail: HELD_DETAIL } : { ...linked, initial: "queued", detail: null };
  });
}
