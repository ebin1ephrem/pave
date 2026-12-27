import { Download, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { StoredReport } from "@/reports/api";
import { versionLabel } from "@/reports/retention";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * One stored profile in the Profiles page list: its ID, the framework version it was made under,
 * when it was generated, and a download. Delete is shown only when `canDelete` (a Merstra admin).
 */
export function StoredReportLine({
  report: r,
  title,
  busy,
  canDelete,
  onDownload,
  onDelete,
}: {
  report: StoredReport;
  title: ReactNode;
  busy: string | null;
  canDelete: boolean;
  onDownload: (r: StoredReport) => void;
  onDelete: (r: StoredReport) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px]">
      {title}
      <span className="font-mono text-[12.5px]">{r.code}</span>
      <span className="text-[12.5px] text-muted">{versionLabel(r.framework_version)}</span>
      <span className="text-muted">{when(r.generated_at)}</span>
      <span className="ml-auto flex gap-2">
        <Button size="sm" variant="secondary" aria-label={`Download report ${r.code}`} disabled={busy === r.id} onClick={() => onDownload(r)}>
          <Download className="size-3.5" aria-hidden="true" /> Download
        </Button>
        {canDelete ? (
          <Button size="sm" variant="ghost" aria-label={`Delete report ${r.code}`} disabled={!!busy} onClick={() => onDelete(r)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
      </span>
    </div>
  );
}
