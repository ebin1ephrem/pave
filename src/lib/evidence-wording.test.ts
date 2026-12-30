import { describe, expect, it } from "vitest";
import type { Checkpoint, EvidenceRow } from "@/founder/api";
import { computeEnrollment } from "@/manager/compute";
import { dimensionSection } from "@/reports/content";
import { attachedNotReliedOn, NONE_RELIED_ON, shownRationale } from "./evidence-wording";

const item = (kind: EvidenceRow["kind"], review_status: EvidenceRow["review_status"] = "pending", used = false) => ({ row: { kind, review_status }, used });
const cp: Checkpoint = { id: "cp", type: "benchmark", status: "submitted", submitted_at: "2026-11-01T09:00:00Z" };
/** Customer at Stage 3 on a written answer, with the given proof attached (none of it a Stage 3 proof). */
const customer = (kinds: EvidenceRow["kind"][]) =>
  computeEnrollment({
    checkpoints: [cp],
    data: {
      cp: {
        responses: [{ question_id: "cus.segment_clarity", option_id: "one_group_named", narrative: "Smallholder dairy farmers with under ten cattle.", carry_status: null }],
        evidence: kinds.map((kind, i) => ({
          id: `e${i}`, checkpoint_id: "cp", kind, url: kind === "link" ? "https://example.org" : null, storage_path: null, file_name: kind === "file" ? "a.pdf" : null,
          evidence_type: "written_offer", dimension: "CUS", question_id: "cus.written_offer", review_status: "pending", review_note: null,
        })),
      },
    },
    scores: [], overrides: [],
  }).checkpoints.benchmark!.dims!.CUS;

describe("evidence attached but not relied on", () => {
  it("names what is attached, and says proof is required from Stage 4", () => {
    expect(attachedNotReliedOn([item("link")], 3)).toBe("A link is attached. Proof is required from Stage 4.");
    expect(attachedNotReliedOn([item("link"), item("link")], 1)).toBe("Links are attached. Proof is required from Stage 4.");
    expect(attachedNotReliedOn([item("file")], 2)).toBe("A file is attached. Proof is required from Stage 4.");
    expect(attachedNotReliedOn([item("file"), item("file")], 2)).toBe("Files are attached. Proof is required from Stage 4.");
    expect(attachedNotReliedOn([item("file"), item("link")], 2)).toBe("Links and files are attached. Proof is required from Stage 4.");
  });

  it("does not give Stage 4 as the reason from Stage 4 up, or when everything was rejected", () => {
    expect(attachedNotReliedOn([item("link")], 5)).toBe("A link is attached, but not relied on for this stage.");
    expect(attachedNotReliedOn([item("link", "rejected")], 3)).toBe("A link is attached, but not relied on for this stage.");
  });

  it("says nothing when nothing is attached, or when something was relied on", () => {
    expect(attachedNotReliedOn([], 3)).toBeNull();
    expect(attachedNotReliedOn([item("link", "accepted", true), item("link")], 3)).toBeNull();
  });

  // Runs the real engine, so a change to its sentence fails here instead of bringing the old words back.
  it("rewords the engine's sentence on the card and in the PDF when a link is attached, and leaves the score alone", () => {
    const d = customer(["link"]);
    expect(d.system).toMatchObject({ stage: 3, confidence: "LOW", rationale: "Stage 3 rests on the written answer only; no proof is attached." });
    expect(shownRationale(d.system.rationale, d.evidence)).toBe("Stage 3 rests on the written answer only. A link is attached. Proof is required from Stage 4.");
    const section = dimensionSection(d, null);
    expect(section.rationale).toEqual(["Stage 3 rests on the written answer only.", "A link is attached.", "Proof is required from Stage 4."]);
    expect(section.reliedOn).toEqual([]);
    expect(section.noneReliedOn).toBe("A link is attached. Proof is required from Stage 4.");
  });

  it("keeps the old words when nothing is attached", () => {
    const d = customer([]);
    expect(shownRationale(d.system.rationale, d.evidence)).toBe(d.system.rationale);
    const section = dimensionSection(d, null);
    expect(section.rationale).toEqual(["Stage 3 rests on the written answer only; no proof is attached."]);
    expect(section.noneReliedOn).toBe(NONE_RELIED_ON);
    expect(NONE_RELIED_ON).toBe("No evidence was relied on at this stage.");
  });
});
