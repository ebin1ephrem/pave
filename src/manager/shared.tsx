import { DIMENSIONS, type DimensionCode } from "../../framework/schema";
import { useSession } from "@/auth/session";
import { CHECKPOINT_LABEL, CHECKPOINT_ORDER, type CheckpointType } from "@/founder/api";
import type { StartupResult } from "./results";

export const DIMENSION_NAME = Object.fromEntries(DIMENSIONS.map((d) => [d.code, d.name])) as Record<DimensionCode, string>;

/** Managers and administrators save scores and can override; Merstra admins only read. */
export function useCanManage(): boolean {
  const { user } = useSession();
  return user?.role === "manager" || user?.role === "customer_admin";
}

/** The latest checkpoint any startup has submitted: the natural default for cohort views. */
export function defaultCheckpoint(startups: StartupResult[]): CheckpointType {
  for (const type of [...CHECKPOINT_ORDER].reverse()) {
    if (startups.some((s) => s.checkpoints[type]?.dims)) return type;
  }
  return "benchmark";
}

export const CHECKPOINT_OPTIONS = CHECKPOINT_ORDER.map((t) => ({ value: t, label: CHECKPOINT_LABEL[t] }));

export const ISSUE_LABEL = { missing: "No evidence", weak: "Weak evidence", rejected: "Evidence rejected" } as const;
