import { DIMENSIONS, STAGES, type DimensionCode } from "../../framework/schema";
import { CHECKPOINT_ORDER, checkpointLabel, reportsChange, type CheckpointType } from "@/founder/api";
import { attachedNotReliedOn, NONE_RELIED_ON, shownRationale } from "@/lib/evidence-wording";
import type { Plan } from "@/manager/collab";
import { averageStage, bottleneckOf, type DimensionResult } from "@/manager/compute";
import type { StartupResult } from "@/manager/results";
import { reportedDelta } from "@/scoring/engine";
import { VPAF } from "@/scoring/framework";

/**
 * Turns scored results into the words and numbers a Venture Progression Profile shows. Pure: the
 * PDF renderer only lays this out, so the content can be tested without drawing anything.
 */

export interface DimensionSection {
  code: DimensionCode;
  name: string;
  stage: number;
  band: string;
  confidence: "High" | "Medium" | "Low";
  adjusted: boolean;
  rationale: string[];
  reliedOn: string[];
  /** Printed under "Evidence relied on" when that list is empty. */
  noneReliedOn: string;
  missing: string[];
  nextActions: string[];
}

export interface StartupProfile {
  startup: string;
  program: string;
  tenant: string | null;
  checkpoint: string;
  submittedAt: string | null;
  average: number;
  bottleneck: string;
  dimensions: DimensionSection[];
  /** Benchmark to Endline change per dimension; null until both are submitted. */
  delta: { name: string; from: number; to: number; change: number }[] | null;
}

const LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));
const BAND = new Map<number, string>(STAGES.map((s) => [s.stage, s.band]));
const CONFIDENCE = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" } as const;
const REVIEW = { accepted: "accepted", weak: "reviewed as weak", rejected: "rejected", pending: "not yet reviewed" } as const;
const NAME = Object.fromEntries(DIMENSIONS.map((d) => [d.code, d.name])) as Record<DimensionCode, string>;
const MAX_ACTIONS = 4;

/** Splits a rationale into short sentences, one per bullet. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Three or four next actions, no dates. A manager's plan for this dimension comes first; any
 * remaining places are filled with the proof the next stages still need. No line appears twice: a
 * drafted plan (src/manager/plan.ts) has one action per piece of proof, all worded as the stage, so a
 * stage that needs two pieces repeats its sentence.
 */
export function nextActions(d: DimensionResult, plan: Plan | null): string[] {
  const planned = (plan?.actions ?? []).filter((a) => a.dimension === d.dimension && a.status === "open").map((a) => a.action.trim());
  const out = [...new Set(planned)];
  const held = new Set(
    d.evidence.filter((e) => e.row.review_status === "accepted" || e.row.review_status === "pending").map((e) => e.row.evidence_type),
  );
  const cells = VPAF.dimensions.find((x) => x.code === d.dimension)!.stages.filter((s) => s.stage > d.finalStage);
  for (const cell of cells) {
    for (const group of cell.evidence_groups) {
      if (out.length >= MAX_ACTIONS) return out;
      if (group.some((t) => held.has(t))) continue;
      group.forEach((t) => held.add(t)); // name each piece of proof once
      out.push(`Produce and attach: ${group.map((t) => LABEL.get(t) ?? t).join(" or ")} (needed for Stage ${cell.stage}).`);
    }
  }
  if (out.length === 0) out.push(d.finalStage >= 9 ? "Keep the evidence for Stage 9 current and reviewed." : "Update the answers at the next checkpoint to claim the next stage; the proof is already attached.");
  return out.slice(0, MAX_ACTIONS);
}

export function dimensionSection(d: DimensionResult, plan: Plan | null): DimensionSection {
  const rationale = sentences(shownRationale(d.system.rationale, d.evidence));
  if (d.override) rationale.unshift(`Adjusted by the program manager from Stage ${d.system.stage} to Stage ${d.finalStage}: ${d.override.justification.trim()}`);
  for (const c of d.system.contradictions) rationale.push(`Not counted because two answers disagree: ${c}`);
  const relied = d.evidence
    .filter((e) => e.used)
    .map((e) => `${LABEL.get(e.row.evidence_type) ?? e.row.evidence_type}${e.carriedFrom ? ` (from ${checkpointLabel(e.carriedFrom)})` : ""}, ${REVIEW[e.row.review_status]}`);
  return {
    code: d.dimension,
    name: NAME[d.dimension],
    stage: d.finalStage,
    band: BAND.get(d.finalStage) ?? "",
    confidence: CONFIDENCE[d.system.confidence],
    adjusted: !!d.override,
    rationale,
    reliedOn: [...new Set(relied)],
    noneReliedOn: attachedNotReliedOn(d.evidence, d.finalStage) ?? NONE_RELIED_ON,
    // Proof for the stages above, then what each unproven lower stage still needs (rule 12).
    missing: [...d.system.evidenceMissing, ...d.system.unprovenNeeds.map((u) => `For Stage ${u.stage}: ${u.needs.join("; ")}`)],
    nextActions: nextActions(d, plan),
  };
}

export function startupProfile(s: StartupResult, type: CheckpointType, plan: Plan | null): StartupProfile {
  const r = s.checkpoints[type];
  if (!r?.dims) throw new Error(`${s.name} has not submitted the ${checkpointLabel(type, s.checkpointSetup)}.`);
  const finals = (t: CheckpointType) => {
    const dims = s.checkpoints[t]?.dims;
    return dims ? Object.fromEntries(DIMENSIONS.map((d) => [d.code, dims[d.code].finalStage])) : undefined;
  };
  const from = finals("benchmark");
  const to = finals("endline");
  const change = reportedDelta({ benchmark: from, endline: to });
  return {
    startup: s.name,
    program: s.programName,
    tenant: s.tenantName,
    checkpoint: checkpointLabel(type, s.checkpointSetup),
    submittedAt: r.checkpoint.submitted_at,
    average: averageStage(r.dims),
    bottleneck: NAME[bottleneckOf(r.dims).dimension],
    dimensions: DIMENSIONS.map((d) => dimensionSection(r.dims![d.code], plan)),
    delta:
      from && to
        ? DIMENSIONS.map((d) => ({ name: d.name, from: from[d.code]!, to: to[d.code]!, change: change[d.code]! }))
        : null,
  };
}

export interface CohortSummary {
  program: string;
  tenant: string | null;
  checkpoint: string;
  dimensionNames: string[];
  rows: { startup: string; stages: (number | null)[]; average: number | null; bottleneck: string | null }[];
  averages: (number | null)[];
  submitted: number;
  total: number;
  bands: { band: string; count: number }[];
  delta: { startup: string; changes: (number | null)[] }[];
  /** False in an Evaluation-only program: it has no Endline, so change is never reported or mentioned. */
  showsChange: boolean;
}

export function cohortSummary(startups: StartupResult[], type: CheckpointType, program: string, tenant: string | null): CohortSummary {
  const rows = startups.map((s) => {
    const dims = s.checkpoints[type]?.dims;
    return {
      startup: s.name,
      stages: DIMENSIONS.map((d) => (dims ? dims[d.code].finalStage : null)),
      average: dims ? averageStage(dims) : null,
      bottleneck: dims ? NAME[bottleneckOf(dims).dimension] : null,
    };
  });
  const scored = rows.filter((r) => r.average !== null);
  const all = scored.flatMap((r) => r.stages as number[]);
  const delta = startups
    .map((s) => {
      const f = (t: CheckpointType) => {
        const dims = s.checkpoints[t]?.dims;
        return dims ? Object.fromEntries(DIMENSIONS.map((d) => [d.code, dims[d.code].finalStage])) : undefined;
      };
      const change = reportedDelta({ benchmark: f("benchmark"), endline: f("endline") });
      return { startup: s.name, changes: DIMENSIONS.map((d) => change[d.code]) };
    })
    .filter((d) => d.changes.some((c) => c !== null));
  return {
    program,
    tenant,
    checkpoint: checkpointLabel(type, startups[0]?.checkpointSetup),
    dimensionNames: DIMENSIONS.map((d) => d.name),
    rows,
    averages: DIMENSIONS.map((_, i) => (scored.length ? scored.reduce((t, r) => t + r.stages[i]!, 0) / scored.length : null)),
    submitted: scored.length,
    total: rows.length,
    bands: ["Explore", "Validate", "Scale"].map((band) => ({ band, count: all.filter((st) => BAND.get(st) === band).length })),
    delta,
    showsChange: reportsChange(startups[0]?.checkpointSetup),
  };
}

/** VPP-<year>-<six characters>, unambiguous characters only. */
export function reportCode(now = new Date(), random: () => number = Math.random): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(random() * chars.length)];
  return `VPP-${now.getUTCFullYear()}-${s}`;
}

export const CHECKPOINTS = CHECKPOINT_ORDER;
