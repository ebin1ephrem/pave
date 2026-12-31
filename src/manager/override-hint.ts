import { OVERRIDE_SAME_AS_CURRENT, OVERRIDE_SAME_AS_SYSTEM } from "@/content/app-copy";
import type { DimensionResult } from "./compute";

/** Why "Save override" is off when the chosen stage is the one already in force; null when it is not. */
export function overrideHint(chosen: number, result: Pick<DimensionResult, "finalStage" | "override">): string | null {
  if (chosen !== result.finalStage) return null;
  return result.override ? OVERRIDE_SAME_AS_CURRENT : OVERRIDE_SAME_AS_SYSTEM;
}
