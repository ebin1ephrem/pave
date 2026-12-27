// Development only: builds the public sample profile PDF. The style guide loads this file only when
// import.meta.env.DEV is true, so it and the sample data never reach the production build.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { SAMPLE_CODE, SAMPLE_FILE_NAME, SAMPLE_GENERATED_AT, sampleProfile } from "@/reports/sample-profile";

export default function SampleProfileDownload() {
  const [state, setState] = useState<"idle" | "building" | "failed">("idle");
  const build = async () => {
    setState("building");
    try {
      const { renderStartupProfile } = await import("@/reports/pdf");
      const blob = await renderStartupProfile(sampleProfile(), {
        code: SAMPLE_CODE,
        generatedAt: SAMPLE_GENERATED_AT,
        frameworkVersion: FRAMEWORK_VERSION,
        sample: true,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = SAMPLE_FILE_NAME;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState("idle");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" disabled={state === "building"} onClick={() => void build()}>
        {state === "building" ? "Building…" : `Download ${SAMPLE_FILE_NAME}`}
      </Button>
      {state === "failed" ? <span className="text-[13px] text-danger">The sample could not be built.</span> : null}
    </div>
  );
}
