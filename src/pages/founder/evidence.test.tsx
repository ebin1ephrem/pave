import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { EvidenceRow } from "@/founder/api";
import { EvidenceList, NO_EVIDENCE_TITLE, type EvidenceGroup } from "./evidence";

const row = (over: Partial<EvidenceRow>): EvidenceRow => ({
  id: "e1",
  checkpoint_id: "c1",
  kind: "file",
  url: null,
  storage_path: "t1/e1/c1/letters.pdf",
  file_name: "letters-of-intent.pdf",
  evidence_type: "letter_of_intent",
  dimension: "CUS",
  question_id: "CUS-1",
  review_status: "pending",
  review_note: null,
  ...over,
});
const render = (groups: EvidenceGroup[]) => renderToStaticMarkup(<MemoryRouter><EvidenceList groups={groups} open={() => undefined} /></MemoryRouter>);

describe("the founder's Evidence page", () => {
  it("lists every attached file and link with its review, never 'No evidence uploaded'", () => {
    const html = render([
      {
        checkpointId: "c1",
        label: "Benchmark",
        items: [
          row({}),
          row({ id: "e2", kind: "link", url: "https://example.org/pilot", file_name: null, storage_path: null, dimension: "PRD", review_status: "weak", review_note: "Add the signed pilot terms" }),
        ],
      },
      { checkpointId: "c2", label: "Midline", items: [row({ id: "e3", checkpoint_id: "c2", review_status: "accepted" })] },
    ]);
    expect(html).not.toContain("No evidence uploaded");
    expect(html).not.toContain(NO_EVIDENCE_TITLE);
    expect(html).toContain("letters-of-intent.pdf");
    expect(html).toContain("https://example.org/pilot");
    expect(html).toContain("Not reviewed yet");
    expect(html).toContain(">Weak<");
    expect(html).toContain(">Accepted<");
    expect(html).toContain("Add the signed pilot terms");
    expect(html).toContain("Customer");
    expect(html).toContain("Product");
    expect(html).toContain('aria-label="Benchmark evidence"');
    expect(html).toContain('aria-label="Midline evidence"');
    // Storage paths are never shown.
    expect(html).not.toContain("t1/e1/c1");
  });

  it("says when nothing is attached yet, and leads to the assessment", () => {
    for (const groups of [[], [{ checkpointId: "c1", label: "Evaluation", items: [] }]]) {
      const html = render(groups);
      expect(html).toContain(NO_EVIDENCE_TITLE);
      expect(html).toMatch(/<a [^>]*href="\/founder\/assessment"[^>]*>Go to the assessment<\/a>/);
    }
  });
});
