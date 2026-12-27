import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StoredReport } from "@/reports/api";
import { StoredReportLine } from "./stored-report-line";

const report = (framework_version: string): StoredReport => ({
  id: "r1",
  code: "VPP-2026-AAAAAA",
  kind: "startup",
  program_id: "p",
  enrollment_id: "e",
  checkpoint_type: "benchmark",
  storage_path: "p/e/VPP-2026-AAAAAA.pdf",
  file_name: "VPP A Benchmark VPP-2026-AAAAAA.pdf",
  generated_at: "2026-12-18T09:00:00Z",
  framework_version,
});

const render = (canDelete: boolean, version = "1.1") =>
  renderToStaticMarkup(
    <StoredReportLine report={report(version)} title={<span>Venture A</span>} busy={null} canDelete={canDelete} onDownload={() => {}} onDelete={() => {}} />,
  );

describe("StoredReportLine on the Profiles page", () => {
  it("shows the framework version each stored profile was made under", () => {
    expect(render(false)).toContain("VPAF 1.1");
    expect(render(false, "1")).toContain("VPAF 1");
  });

  it("offers delete to a Merstra admin only; download stays for everyone", () => {
    expect(render(true)).toContain('aria-label="Delete report VPP-2026-AAAAAA"');
    expect(render(false)).not.toContain("Delete report");
    expect(render(false)).toContain('aria-label="Download report VPP-2026-AAAAAA"');
  });
});
