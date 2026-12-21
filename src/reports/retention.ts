import type { Role } from "@/auth/session";
import type { CheckpointType } from "@/founder/api";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { emailUsSentence } from "@/site/config";

/**
 * Stored profiles are never lost (docs/version-retention-spec.md section 3): each one records the
 * framework version it was made under, and only a Merstra admin can delete one. The database
 * enforces both (migration 20261218120000); these helpers keep the app in step with it.
 */

/** How a framework version is shown: in the PDF footer and in the stored-profiles list. */
export const versionLabel = (version: string) => `VPAF ${version}`;

/** Only a Merstra admin may delete a stored profile, row or file. */
export const canDeleteProfiles = (role: Role | null | undefined) => role === "merstra_admin";

/**
 * The row stored for a generated profile. The profile is drawn from results computed under the
 * current framework version, so that is the version it records.
 */
export function reportInsert(input: {
  code: string;
  kind: "startup" | "cohort";
  programId: string;
  enrollmentId: string | null;
  type: CheckpointType;
  storagePath: string;
  fileName: string;
}) {
  return {
    code: input.code,
    kind: input.kind,
    program_id: input.programId,
    enrollment_id: input.enrollmentId,
    checkpoint_type: input.type,
    storage_path: input.storagePath,
    file_name: input.fileName,
    framework_version: FRAMEWORK_VERSION,
  };
}

/** A delete refused by row-level security matches no rows rather than failing: say so plainly. */
export function deletedOne(rows: unknown[] | null, code: string): void {
  if (!rows || rows.length === 0) throw new Error(`Report ${code} was not deleted. Only a Merstra admin can delete stored profiles.`);
}

/** Why a startup with stored profiles cannot be deleted, or null when it has none. */
export function profilesBlock(count: number): string | null {
  if (count === 0) return null;
  const one = count === 1;
  return `This startup has ${count} stored profile${one ? "" : "s"}. A Merstra admin must delete ${one ? "it" : "them"} on the Profiles page before the startup can be deleted. Nothing was deleted. ${emailUsSentence()}`.trimEnd();
}
