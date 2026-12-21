import { ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState } from "@/components/patterns/notice";
import { StatusCard } from "@/components/patterns/status-card";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import type { BadgeTone } from "@/components/ui/badge";
import type { CheckpointStatus } from "@/founder/api";
import { useEnrollment } from "@/founder/use-enrollment";
import { useCheckpoints } from "@/lib/checkpoints";

const STATUS: Record<CheckpointStatus, { label: string; tone: BadgeTone; cta: string }> = {
  not_started: { label: "Not started", tone: "neutral", cta: "Start" },
  in_progress: { label: "In progress", tone: "accent", cta: "Continue" },
  submitted: { label: "Submitted", tone: "dark", cta: "View answers" },
  reviewed: { label: "Reviewed", tone: "ok", cta: "View answers" },
};

const ABOUT: Record<string, string> = {
  benchmark: "Where you stand at the start of the program.",
  midline: "What has changed since the Benchmark.",
  endline: "Where you stand at the end. Your reported progress is Benchmark to Endline.",
};

export default function FounderAssessment() {
  const { label: cpLabel } = useCheckpoints();
  const { status, enrollment, reload } = useEnrollment();

  return (
    <AppShell>
      <PageHeader
        eyebrow={enrollment?.startupName}
        title="Assessment"
        description="Each checkpoint has six steps, one per dimension, and saves as you go."
      />
      <PageBody>
        {status === "loading" ? (
          <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>
        ) : status === "error" ? (
          <LoadState loading={false} error="Your checkpoints could not be loaded." onRetry={reload}>
            {null}
          </LoadState>
        ) : !enrollment ? (
          <EmptyState
            icon={ClipboardList}
            title="No checkpoint is open"
            body="Your startup is not enrolled in a program yet. You will get an email when your program manager adds you."
          />
        ) : (
          <div className={`grid gap-4 ${enrollment.checkpoints.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
            {enrollment.checkpoints.map((c, i) => {
              const before = enrollment.checkpoints[i - 1];
              const priorPending = !!before && (before.status === "not_started" || before.status === "in_progress") && c.status === "not_started";
              const window = enrollment.windows[c.type];
              const closed = !window?.is_open && (c.status === "not_started" || c.status === "in_progress");
              const waiting = priorPending || (closed && c.status === "not_started");
              const s = STATUS[c.status];
              const dueText = window?.due_date
                ? new Date(`${window.due_date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
                : null;
              return (
                <StatusCard
                  key={c.id}
                  href={waiting ? undefined : `/founder/assessment/${c.type}`}
                  title={cpLabel(c.type)}
                  subtitle={enrollment.setup === "evaluation" ? "Single assessment" : `Checkpoint ${i + 1} of ${enrollment.checkpoints.length}`}
                  description={enrollment.setup === "evaluation" ? "Where your startup stands today, across six dimensions." : ABOUT[c.type]}
                  statuses={[
                    priorPending
                      ? { label: `Opens after ${cpLabel(before!.type)}`, tone: "faint" }
                      : closed
                        ? { label: c.status === "in_progress" ? "Closed by your manager" : "Not open yet", tone: "faint" }
                        : { label: s.label, tone: s.tone },
                  ]}
                  facts={
                    c.submitted_at
                      ? [{ label: "Submitted", value: new Date(c.submitted_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) }]
                      : dueText && !closed
                        ? [{ label: "Due", value: dueText }]
                        : []
                  }
                  cta={waiting ? undefined : closed ? "View answers" : s.cta}
                  muted={waiting}
                />
              );
            })}
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}
