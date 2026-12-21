// The signed-in Privacy page: what the person agreed to, and the two optional choices they can
// change. Reads my_consent() and writes set_consent_choice(); both act for the signed-in caller
// only. Nothing is stored on the device.

import type { Role } from "@/auth/session";
import { MARKETING_VERSION, RESEARCH_VERSION } from "@/content/consent";
import { supabase } from "@/lib/supabase";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => supabase.rpc(fn, args);

/** Everyone signed in with a role can open the page. */
export const PRIVACY_ROLES: Role[] = ["founder", "manager", "customer_admin", "merstra_admin"];

export type Purpose = "research" | "marketing";

/** The text version each choice is saved against: the one the page shows. */
export const CURRENT_VERSION: Record<Purpose, string> = { research: RESEARCH_VERSION, marketing: MARKETING_VERSION };

/** One optional choice. A null version means the person has never chosen: it is off. */
export interface Choice {
  granted: boolean;
  version: string | null;
  decidedAt: string | null;
}

export interface PrivacyRecord {
  /** True when the person has a consents row (founders get one at first sign-in). */
  hasRecord: boolean;
  /** The data notice (essential use). Null version: no notice on record for this person. */
  notice: { version: string | null; acceptedAt: string | null };
  research: Choice;
  marketing: Choice;
}

export const LOAD_ERROR = "Your privacy settings could not be loaded.";
export const SAVE_ERROR = "Not saved. Your earlier choice is kept.";

const NONE: Choice = { granted: false, version: null, decidedAt: null };

/** The caller's record from my_consent(). No row (never answered anything) reads as all off. */
export async function loadPrivacy(call: Rpc = rpc): Promise<PrivacyRecord> {
  const { data, error } = await call("my_consent");
  if (error) throw new Error(LOAD_ERROR);
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!row) return { hasRecord: false, notice: { version: null, acceptedAt: null }, research: { ...NONE }, marketing: { ...NONE } };
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    hasRecord: true,
    notice: { version: text(row.notice_version), acceptedAt: text(row.accepted_at) },
    research: { granted: row.research === true, version: text(row.research_version), decidedAt: text(row.research_decided_at) },
    marketing: { granted: row.marketing === true, version: text(row.marketing_version), decidedAt: text(row.marketing_decided_at) },
  };
}

/**
 * Whether the page offers the research and marketing switches: to founders, and to anyone else who
 * already has a consents row. Other roles have no record, and set_consent_choice would refuse them.
 */
export const showsChoices = (role: Role | null | undefined, record: PrivacyRecord): boolean => role === "founder" || record.hasRecord;

/** Shown instead of the switches to a manager, customer admin or Merstra admin with no record. */
export const NOT_A_FOUNDER = "Your data notice, research and marketing choices apply to founders. If you want to see or remove your data,";

/** Saves one choice against the text version on the page; returns what is now stored. */
export async function saveChoice(purpose: Purpose, granted: boolean, call: Rpc = rpc, now: () => Date = () => new Date()): Promise<Choice> {
  const version = CURRENT_VERSION[purpose];
  const { error } = await call("set_consent_choice", { _purpose: purpose, _granted: granted, _text_version: version });
  if (error) throw new Error(SAVE_ERROR);
  return { granted, version, decidedAt: now().toISOString() };
}

/** Where one switch's save stands. `want` is the value being saved, or the one that failed. */
export type SaveState = { status: "idle" } | { status: "saving"; want: boolean } | { status: "saved" } | { status: "failed"; want: boolean };

export interface ChoiceState {
  stored: Choice;
  save: SaveState;
}

export type ChoiceAction = { type: "start"; want: boolean } | { type: "saved"; choice: Choice } | { type: "failed" };

/**
 * One switch. The stored value changes only when the database confirmed it; a failed save leaves
 * the stored value as it was, so the page never keeps showing a value that was not saved.
 */
export function choiceReducer(state: ChoiceState, action: ChoiceAction): ChoiceState {
  switch (action.type) {
    case "start":
      return state.save.status === "saving" ? state : { ...state, save: { status: "saving", want: action.want } };
    case "saved":
      return { stored: action.choice, save: { status: "saved" } };
    case "failed":
      return state.save.status === "saving" ? { ...state, save: { status: "failed", want: state.save.want } } : state;
  }
}

/** What the switch shows: the value being saved while it saves, otherwise the stored value. */
export const shownValue = (s: ChoiceState): boolean => (s.save.status === "saving" ? s.save.want : s.stored.granted);

/** "20 Dec 2026"; "" for no date. */
export function formatDay(iso: string | null, locale?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

/** The line under a choice: its version and date, or that it was never chosen. */
export function choiceMeta(c: Choice, locale?: string): string {
  if (!c.version) return "Not chosen yet";
  const day = formatDay(c.decidedAt, locale);
  return `Version ${c.version}${day ? ` · Chosen ${day}` : ""}`;
}

/** The line under the notice: its version and the day it was accepted, or that none is on record. */
export function noticeMeta(n: PrivacyRecord["notice"], locale?: string): string {
  if (!n.version) return "No acceptance on record";
  const day = formatDay(n.acceptedAt, locale);
  return `Version ${n.version}${day ? ` · Accepted ${day}` : ""}`;
}

// Download my data -------------------------------------------------------------------------------

export const EXPORT_ERROR = "Your data could not be downloaded.";

/** pave-my-data-YYYY-MM-DD.json, on the person's own calendar day. */
export function exportFileName(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `pave-my-data-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

/** The caller's own data from my_data_export(). The server finds it from the session; nothing is passed. */
export async function fetchMyData(call: Rpc = rpc): Promise<unknown> {
  const { data, error } = await call("my_data_export");
  if (error || data === null || typeof data !== "object") throw new Error(EXPORT_ERROR);
  return data;
}

type SaveFile = (json: string, fileName: string) => void;

/** Saves text as a .json download in the browser. Nothing is kept on the device beyond the file. */
export const saveJsonFile: SaveFile = (json, fileName) => {
  const href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
};

/** Fetches the document and saves it; resolves to the file name. Throws EXPORT_ERROR on failure. */
export async function downloadMyData(call: Rpc = rpc, now: () => Date = () => new Date(), save: SaveFile = saveJsonFile): Promise<string> {
  const data = await fetchMyData(call);
  const name = exportFileName(now());
  try {
    save(JSON.stringify(data, null, 2), name);
  } catch {
    throw new Error(EXPORT_ERROR);
  }
  return name;
}
