import { checkpointLabel, type CheckpointType } from "@/founder/api";
import { supabase } from "@/lib/supabase";
import { loadPlans } from "@/manager/collab";
import { logExport } from "@/ops/api";
import type { StartupResult } from "@/manager/results";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { assertPdf } from "./bulk";
import { cohortSummary, reportCode, startupProfile } from "./content";
import { pageThrough } from "./listing";
import type { Meta } from "./pdf";
import { deletedOne, reportInsert } from "./retention";

/**
 * Generates Venture Progression Profiles in the browser, stores each PDF in the private `reports`
 * bucket and records it, so the same file can be downloaded again later and quoted by its ID.
 */

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}
function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export interface StoredReport {
  id: string;
  code: string;
  kind: "startup" | "cohort";
  program_id: string;
  enrollment_id: string | null;
  checkpoint_type: CheckpointType;
  storage_path: string;
  file_name: string;
  generated_at: string;
  /** The framework version the profile was made under, e.g. "1.1". */
  framework_version: string;
}
const COLUMNS = "id, code, kind, program_id, enrollment_id, checkpoint_type, storage_path, file_name, generated_at, framework_version";

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "startup";

// Tenant logo -------------------------------------------------------------------------------------

const logos = new Map<string, Promise<Meta["logo"]>>();

/** The tenant's logo, ready to draw on a cover; null when none is set or it cannot be read. */
export function tenantLogo(tenantId: string): Promise<Meta["logo"]> {
  let p = logos.get(tenantId);
  if (!p) {
    p = (async () => {
      const { data: t } = await db().from("tenants").select("logo_path").eq("id", tenantId).maybeSingle();
      const path = (t as { logo_path: string | null } | null)?.logo_path;
      if (!path) return null;
      const { data, error } = await db().storage.from("branding").download(path);
      if (error || !data) return null;
      return imageInfo(data, path.endsWith(".png") ? "PNG" : "JPEG");
    })().catch(() => null);
    logos.set(tenantId, p);
  }
  return p;
}

async function imageInfo(blob: Blob, format: "PNG" | "JPEG"): Promise<NonNullable<Meta["logo"]>> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("The logo could not be read as an image."));
    img.src = dataUrl;
  });
  return { dataUrl, format, width, height };
}

export const LOGO_MAX_BYTES = 1024 * 1024;

/** Replaces the tenant's logo. PNG or JPEG, up to 1 MB. */
export async function uploadLogo(tenantId: string, file: File): Promise<string> {
  const ext = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : null;
  if (!ext) throw new Error("Use a PNG or JPEG image.");
  if (file.size > LOGO_MAX_BYTES) throw new Error("The logo must be 1 MB or smaller.");
  await imageInfo(file, ext === "png" ? "PNG" : "JPEG"); // rejects files that are not really images
  const path = `${tenantId}/logo.${ext}`;
  const { error } = await db().storage.from("branding").upload(path, file, { upsert: true, contentType: file.type });
  fail(error);
  const other = `${tenantId}/logo.${ext === "png" ? "jpg" : "png"}`;
  await db().storage.from("branding").remove([other]);
  const { error: e2 } = await db().from("tenants").update({ logo_path: path }).eq("id", tenantId);
  fail(e2);
  logos.delete(tenantId);
  return path;
}

export async function removeLogo(tenantId: string): Promise<void> {
  const { error } = await db().storage.from("branding").remove([`${tenantId}/logo.png`, `${tenantId}/logo.jpg`]);
  fail(error);
  const { error: e2 } = await db().from("tenants").update({ logo_path: null }).eq("id", tenantId);
  fail(e2);
  logos.delete(tenantId);
}

export async function logoPreview(tenantId: string): Promise<string | null> {
  return (await tenantLogo(tenantId))?.dataUrl ?? null;
}

// Generation ------------------------------------------------------------------------------------

async function store(input: {
  blob: Blob;
  code: string;
  kind: "startup" | "cohort";
  programId: string;
  enrollmentId: string | null;
  type: CheckpointType;
  fileName: string;
}): Promise<StoredReport> {
  await assertPdf(input.blob); // never store a blank or broken file
  const path = `${input.programId}/${input.enrollmentId ?? "cohort"}/${input.code}.pdf`;
  const { error } = await db().storage.from("reports").upload(path, input.blob, { contentType: "application/pdf", upsert: false });
  fail(error);
  const { data, error: e2 } = await db()
    .from("reports")
    .insert(reportInsert({ ...input, storagePath: path }))
    .select(COLUMNS)
    .single();
  if (e2) {
    await db().storage.from("reports").remove([path]);
    throw new Error(e2.message);
  }
  return data as StoredReport;
}

/** Runs a renderer, turning a drawing failure into a plain reason for the manager. */
async function drawn(render: () => Promise<Blob>): Promise<Blob> {
  try {
    return await render();
  } catch (e) {
    throw new Error(`The PDF could not be drawn${e instanceof Error && e.message ? ` (${e.message})` : ""}. Nothing was stored.`);
  }
}

/** Builds, stores and records one startup's profile for a submitted checkpoint. */
export async function generateStartupReport(s: StartupResult, type: CheckpointType): Promise<StoredReport> {
  const r = s.checkpoints[type];
  if (!r?.dims) throw new Error(`${s.name} has not submitted the ${checkpointLabel(type, s.checkpointSetup)}.`);
  const plans = await loadPlans([r.checkpoint.id]);
  const content = startupProfile(s, type, plans[r.checkpoint.id] ?? null);
  const [{ renderStartupProfile }, logo] = await Promise.all([import("./pdf"), tenantLogo(s.tenantId)]);
  const now = new Date();
  const code = reportCode(now);
  const blob = await drawn(() => renderStartupProfile(content, { code, generatedAt: now, frameworkVersion: FRAMEWORK_VERSION, logo }));
  return store({
    blob,
    code,
    kind: "startup",
    programId: s.programId,
    enrollmentId: s.enrollmentId,
    type,
    fileName: `VPP ${slug(s.name)} ${checkpointLabel(type, s.checkpointSetup)} ${code}.pdf`,
  });
}

export async function generateCohortReport(startups: StartupResult[], type: CheckpointType): Promise<StoredReport> {
  const first = startups[0];
  if (!first) throw new Error("There are no startups in this program.");
  if (!startups.some((s) => s.checkpoints[type]?.dims)) throw new Error(`No startup has submitted the ${checkpointLabel(type, startups[0]?.checkpointSetup)} yet.`);
  const content = cohortSummary(startups, type, first.programName, first.tenantName);
  const [{ renderCohortSummary }, logo] = await Promise.all([import("./pdf"), tenantLogo(first.tenantId)]);
  const now = new Date();
  const code = reportCode(now);
  const blob = await drawn(() => renderCohortSummary(content, { code, generatedAt: now, frameworkVersion: FRAMEWORK_VERSION, logo }));
  return store({
    blob,
    code,
    kind: "cohort",
    programId: first.programId,
    enrollmentId: null,
    type,
    fileName: `Cohort ${slug(first.programName)} ${checkpointLabel(type, first.checkpointSetup)} ${code}.pdf`,
  });
}

// Listing and download ----------------------------------------------------------------------------

/**
 * Every stored report for a program or for some enrollments, newest first. Loaded in ranges of 500
 * until the total count is reached, so no report is left out however many there are.
 */
export async function listReports(filter: { programId: string } | { enrollmentIds: string[] }): Promise<StoredReport[]> {
  if ("enrollmentIds" in filter && filter.enrollmentIds.length === 0) return [];
  return pageThrough(async (from, to) => {
    let q = db()
      .from("reports")
      .select(COLUMNS, { count: "exact" })
      .order("generated_at", { ascending: false })
      .order("id", { ascending: false }) // a stable order, so ranges never skip or repeat a row
      .range(from, to);
    q = "programId" in filter ? q.eq("program_id", filter.programId) : q.in("enrollment_id", filter.enrollmentIds);
    const { data, error, count } = await q;
    fail(error);
    return { rows: (data ?? []) as StoredReport[], total: count ?? null };
  }, 500);
}

/** Downloads a stored report under its file name. */
export async function downloadReport(r: StoredReport): Promise<void> {
  // Recorded in the audit log first; nothing is downloaded if that fails.
  await logExport("report_download", r.id);
  const { data, error } = await db().storage.from("reports").createSignedUrl(r.storage_path, 60, { download: r.file_name });
  fail(error);
  const a = document.createElement("a");
  a.href = data!.signedUrl;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Deletes a stored profile, row then file. Only a Merstra admin may; anyone else gets a plain refusal. */
export async function deleteReport(r: StoredReport): Promise<void> {
  const { data, error } = await db().from("reports").delete().eq("id", r.id).select("id");
  fail(error);
  deletedOne(data, r.code);
  const removed = await db().storage.from("reports").remove([r.storage_path]);
  if (removed.error) throw new Error(`Report ${r.code} was deleted, but its file could not be removed (${removed.error.message}).`);
}

/**
 * Deletes the given reports one at a time through deleteReport. A failure on one is recorded and
 * the rest are still tried. Only the reports passed in are touched.
 */
export async function deleteReports(reports: StoredReport[]): Promise<{ deleted: string[]; failed: { code: string; reason: string }[] }> {
  const deleted: string[] = [];
  const failed: { code: string; reason: string }[] = [];
  for (const r of reports) {
    try {
      await deleteReport(r);
      deleted.push(r.code);
    } catch (e) {
      failed.push({ code: r.code, reason: e instanceof Error && e.message ? e.message : "Could not be deleted." });
    }
  }
  return { deleted, failed };
}
