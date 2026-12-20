import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CheckpointSetup } from "@/founder/api";
import { supabase } from "@/lib/supabase";
import { fromMyConsent, needsConsent, NOTHING_NEEDED, recordConsentArgs, type ConsentNeeds, type MyConsentRow } from "./consent";
import { watchSession } from "./watch-session";

export type Role = "merstra_admin" | "customer_admin" | "manager" | "founder";

export const ROLE_LABEL: Record<Role, string> = {
  merstra_admin: "Merstra admin",
  customer_admin: "Customer admin",
  manager: "Program manager",
  founder: "Founder",
};

export const ROLE_HOME: Record<Role, string> = {
  merstra_admin: "/admin",
  customer_admin: "/customer",
  manager: "/manager",
  // The startup profile: where the invitation link and the consent screen lead.
  founder: "/founder/profile",
};

/** When someone holds several roles, the shell opens on the widest one. */
const ROLE_ORDER: Role[] = ["merstra_admin", "customer_admin", "manager", "founder"];

export interface Program {
  id: string;
  name: string;
  /** Founders cannot read tenant records, so this is absent for them. */
  tenant: string | null;
  checkpointSetup: CheckpointSetup;
}

export interface SessionUser {
  name: string;
  email: string;
  /** Null when the account exists but has not been given access to anything yet. */
  role: Role | null;
  programs: Program[];
  /** The tenant the role applies to. Null for Merstra admins. */
  tenantId: string | null;
  /** Founders must answer the consent screen before using PAVE (src/content/consent.ts versions). */
  consented: boolean;
  /** What the consent screen still has to ask: the notice, and each optional choice not yet answered. */
  consentNeeds: ConsentNeeds;
  preview: boolean;
}

interface SessionValue {
  /** True until the first check of the stored session has finished. */
  loading: boolean;
  user: SessionUser | null;
  programId: string | null;
  setProgramId: (id: string) => void;
  /** Sends a sign-in link. Resolves to an error message, or null when the email was accepted. */
  signInWithEmail: (email: string) => Promise<string | null>;
  /** Development only: open the shell as a sample user without signing in. */
  previewAs: (role: Role) => void;
  /**
   * Records the notice and the optional choices the screen asked about (record_consent).
   * Resolves to an error message or null.
   */
  acceptConsent: (choices: { research: boolean; marketing: boolean }) => Promise<string | null>;
  /** Records a program's new checkpoint setup in the session, after it was saved. */
  setProgramSetup: (programId: string, setup: CheckpointSetup) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

const PREVIEW_PROGRAMS: Program[] = [
  { id: "sample-1", name: "Sample program A", tenant: "Sample incubator", checkpointSetup: "full" },
  { id: "sample-2", name: "Sample program B", tenant: "Sample incubator", checkpointSetup: "full" },
];

function previewUser(role: Role): SessionUser {
  return {
    name: `Sample ${ROLE_LABEL[role].toLowerCase()}`,
    email: "sample.user@example.org",
    role,
    programs: role === "merstra_admin" ? [] : role === "founder" ? PREVIEW_PROGRAMS.slice(0, 1) : PREVIEW_PROGRAMS,
    tenantId: null,
    consented: true,
    consentNeeds: NOTHING_NEEDED,
    preview: true,
  };
}

async function loadUser(userId: string, email: string): Promise<SessionUser> {
  if (!supabase) throw new Error("Supabase is not configured");
  const [roles, programs, profile, consent] = await Promise.all([
    supabase.rpc("my_roles"),
    supabase.from("programs").select("id, name, checkpoint_setup, tenants(name)").order("name"),
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    // The caller's own current consent; no row before their first answer.
    supabase.rpc("my_consent").maybeSingle<MyConsentRow>(),
  ]);
  if (roles.error) throw roles.error;
  if (programs.error) throw programs.error;

  const rows = roles.data as { role: Role; tenant_id: string | null }[];
  const role = ROLE_ORDER.find((r) => rows.some((x) => x.role === r)) ?? null;
  // As before, an unreadable consent counts as not answered: the screen asks, and saving reports any problem.
  const consentNeeds = needsConsent(consent.error ? null : fromMyConsent(consent.data));
  return {
    name: profile.data?.full_name || email,
    email,
    role,
    tenantId: rows.find((x) => x.role === role)?.tenant_id ?? null,
    consented: !consentNeeds.any,
    consentNeeds,
    programs: (programs.data as unknown as { id: string; name: string; checkpoint_setup: CheckpointSetup; tenants: { name: string } | null }[]).map((p) => ({
      id: p.id,
      name: p.name,
      checkpointSetup: p.checkpoint_setup ?? "full",
      tenant: p.tenants?.name ?? null,
    })),
    preview: false,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(supabase !== null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [programId, setProgramId] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    // A failed reload on a token refresh keeps the loaded user; only a sign-out clears it.
    return watchSession(supabase.auth, loadUser, {
      setUser,
      loaded: (next) => setProgramId((current) => (next.programs.some((p) => p.id === current) ? current : (next.programs[0]?.id ?? null))),
      setLoading,
    });
  }, []);

  const signInWithEmail = useCallback(async (email: string) => {
    if (!supabase) return "Sign-in is not configured for this build.";
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Accounts are created by invitation only; an unknown address gets no link.
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/sign-in` },
    });
    if (!error) return null;
    return error.status === 429
      ? "Too many attempts. Wait a minute and try again."
      : "We could not send a link to that address. Check it, or ask your program manager for an invitation.";
  }, []);

  const previewAs = useCallback((role: Role) => {
    if (!import.meta.env.DEV) return;
    const next = previewUser(role);
    setUser(next);
    setProgramId(next.programs[0]?.id ?? null);
  }, []);

  const acceptConsent = useCallback(
    async (choices: { research: boolean; marketing: boolean }) => {
      if (!supabase) return "PAVE is not connected to its database.";
      const { data } = await supabase.auth.getUser();
      if (!data.user) return "Sign in again.";
      // The function writes for the signed-in caller only, with the version of each text shown.
      const { error } = await supabase.rpc("record_consent", recordConsentArgs(user?.consentNeeds ?? NOTHING_NEEDED, choices));
      if (error) return "Your choice could not be saved. Try again.";
      setUser((u) => (u ? { ...u, consented: true, consentNeeds: NOTHING_NEEDED } : u));
      return null;
    },
    [user?.consentNeeds],
  );

  const setProgramSetup = useCallback((id: string, setup: CheckpointSetup) => {
    setUser((u) => (u ? { ...u, programs: u.programs.map((p) => (p.id === id ? { ...p, checkpointSetup: setup } : p)) } : u));
  }, []);

  const signOut = useCallback(async () => {
    setUser(null);
    setProgramId(null);
    await supabase?.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ loading, user, programId, setProgramId, signInWithEmail, previewAs, acceptConsent, setProgramSetup, signOut }),
    [loading, user, programId, signInWithEmail, previewAs, acceptConsent, setProgramSetup, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}
