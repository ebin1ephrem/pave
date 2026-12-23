import { ExternalLink, FileText, FolderOpen, Link2 } from "lucide-react";
import { Link } from "react-router-dom";
import { DIMENSIONS } from "../../../framework/schema";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState } from "@/components/patterns/notice";
import { SectionHeader } from "@/components/patterns/section-header";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { checkpointLabel, evidenceHref, loadCheckpointData, type EvidenceRow } from "@/founder/api";
import { useEnrollment } from "@/founder/use-enrollment";
import { useLoad } from "@/lib/use-load";
import { VPAF } from "@/scoring/framework";

const DIMENSION_NAME = new Map<string, string>(DIMENSIONS.map((d) => [d.code, d.name]));
const EVIDENCE_LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));
const REVIEW_BADGE: Record<EvidenceRow["review_status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Not reviewed yet", tone: "neutral" },
  accepted: { label: "Accepted", tone: "ok" },
  weak: { label: "Weak", tone: "warn" },
  rejected: { label: "Rejected", tone: "danger" },
};

/** One checkpoint's evidence, under that checkpoint's name in the founder's own program. */
export interface EvidenceGroup {
  checkpointId: string;
  label: string;
  items: EvidenceRow[];
}

export const NO_EVIDENCE_TITLE = "No evidence attached yet";

/**
 * /founder/evidence: every file and link attached to the founder's checkpoints in the selected
 * program, with the manager's review of each. Evidence is added and replaced on the assessment
 * itself; this page lists it.
 */
export default function FounderEvidence() {
  const { status, enrollment, reload: reloadEnrollment } = useEnrollment();
  const checkpoints = enrollment?.checkpoints ?? [];
  const key = enrollment ? `${enrollment.id}:${checkpoints.map((c) => `${c.id}-${c.status}`).join(",")}` : null;
  const { data, loading, error, reload } = useLoad<EvidenceGroup[]>(key, () =>
    Promise.all(
      checkpoints.map(async (c) => ({
        checkpointId: c.id,
        label: checkpointLabel(c.type, enrollment!.setup),
        items: (await loadCheckpointData(c.id)).evidence,
      })),
    ),
  );

  return (
    <AppShell>
      <PageHeader
        eyebrow={enrollment?.startupName}
        title="Evidence"
        description="Every file and link attached to your answers, with your manager's review of each. Add or replace evidence on the assessment itself."
      />
      <PageBody>
        <LoadState
          loading={status === "loading" || loading}
          error={status === "error" ? "Your evidence could not be loaded." : error}
          onRetry={status === "error" ? reloadEnrollment : reload}
        >
          {!enrollment ? (
            <EmptyState
              icon={FolderOpen}
              title={NO_EVIDENCE_TITLE}
              body="Your startup is not enrolled in a program yet. You will get an email when your program manager adds you."
            />
          ) : (
            <EvidenceList groups={data ?? []} />
          )}
        </LoadState>
      </PageBody>
    </AppShell>
  );
}

/** The evidence, grouped by checkpoint; an empty state with a way to the assessment when there is none. */
export function EvidenceList({ groups, open = openEvidence }: { groups: EvidenceGroup[]; open?: (item: EvidenceRow) => void }) {
  const shown = groups.filter((g) => g.items.length > 0);
  if (shown.length === 0) {
    return (
      <EmptyState
        icon={FolderOpen}
        title={NO_EVIDENCE_TITLE}
        body="Files and links you attach to your answers are listed here, with your manager's review of each."
        action={
          <Button asChild size="sm" variant="secondary">
            <Link to="/founder/assessment">Go to the assessment</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="grid gap-10">
      {shown.map((g) => (
        <section key={g.checkpointId} aria-label={`${g.label} evidence`}>
          <SectionHeader eyebrow={`${g.items.length} ${g.items.length === 1 ? "item" : "items"}`} title={g.label} />
          <ul className="mt-4 divide-y divide-line rounded-[12px] border border-line bg-canvas">
            {g.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-[6px] bg-subtle text-muted">
                  {item.kind === "file" ? <FileText className="size-3.5" aria-hidden="true" /> : <Link2 className="size-3.5" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => open(item)}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1 text-left text-[13.5px] font-medium underline-offset-2 hover:underline"
                  >
                    <span className="truncate">{item.kind === "file" ? item.file_name : item.url}</span>
                    <ExternalLink className="size-3 shrink-0 text-faint" aria-hidden="true" />
                  </button>
                  <span className="block text-[12px] text-muted">
                    {DIMENSION_NAME.get(item.dimension) ?? item.dimension} · {EVIDENCE_LABEL.get(item.evidence_type) ?? item.evidence_type}
                    {item.review_note ? ` · “${item.review_note}”` : ""}
                  </span>
                </span>
                <Badge tone={REVIEW_BADGE[item.review_status].tone}>{REVIEW_BADGE[item.review_status].label}</Badge>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Opens a link, or a short-lived link to a private file, in a new tab. */
function openEvidence(item: EvidenceRow) {
  void evidenceHref(item).then((href) => {
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  });
}
