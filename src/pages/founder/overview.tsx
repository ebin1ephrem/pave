import { LayoutDashboard } from "lucide-react";
import { needsProof, PROOF_RULE } from "@/lib/proof-rule";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { DIMENSIONS } from "../../../framework/schema";
import { CommentThread } from "@/components/collab/comment-thread";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState } from "@/components/patterns/notice";
import { StoredProfiles } from "@/components/reports/report-actions";
import { SectionHeader } from "@/components/patterns/section-header";
import { bandOf, StageBadge } from "@/components/patterns/stage-badge";
import { StatStrip } from "@/components/patterns/stat-tile";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Checkpoint } from "@/founder/api";
import { overviewState } from "@/founder/overview-state";
import { shownRationale } from "@/lib/evidence-wording";
import { cn } from "@/lib/utils";
import { listComments, type Comment } from "@/manager/collab";
import { latestSubmitted, type StoredOverride } from "@/manager/compute";
import { loadResults } from "@/manager/results";
import { bottleneck, strengthenHint, type DimensionScore } from "@/scoring/engine";
import { useCheckpoints } from "@/lib/checkpoints";

/** What the founder sees per dimension: the final stage, and the override behind it if there is one. */
type Shown = DimensionScore & { override: StoredOverride | null };
import { useEnrollment } from "@/founder/use-enrollment";

const DIMENSION_NAME = new Map(DIMENSIONS.map((d) => [d.code, d.name]));
const CONFIDENCE_TEXT = { HIGH: "High confidence", MEDIUM: "Medium confidence", LOW: "Low confidence" } as const;
// Lime alone is too light to see on white: the Scale bar has an ink edge (3:1 for graphics, WCAG 1.4.11).
const BAND_BAR = { Explore: "bg-faint", Validate: "bg-ink", Scale: "bg-accent ring-1 ring-ink ring-inset" } as const;

export default function FounderOverview() {
  const { label: cpLabel } = useCheckpoints();
  const { status, enrollment, reload } = useEnrollment();
  const location = useLocation();
  const justSubmitted = (location.state as { submitted?: string } | null)?.submitted;
  const [profile, setProfile] = useState<{ checkpoint: Checkpoint; scores: Shown[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const reloadComments = () => {
    if (enrollment) listComments(enrollment.id).then(setComments).catch(() => undefined);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reloadComments, [enrollment?.id]);

  useEffect(() => {
    // A failed enrollment load has nothing to wait for: show the error, not "Loading…" for ever.
    if (status === "error") return setLoading(false);
    if (status !== "ready") return;
    const submitted = (enrollment?.checkpoints ?? []).filter((c) => c.status === "submitted" || c.status === "reviewed");
    if (submitted.length === 0) {
      setProfile(null);
      return setLoading(false);
    }
    let cancelled = false;
    setLoading(true);
    loadResults({ enrollmentId: enrollment!.id }, false)
      .then((results) => {
        if (cancelled) return;
        const latest = results.startups[0] ? latestSubmitted(results.startups[0].checkpoints) : null;
        setProfile(
          latest?.dims
            ? {
                checkpoint: latest.checkpoint,
                scores: Object.values(latest.dims).map((d) => ({ ...d.system, rationale: shownRationale(d.system.rationale, d.evidence), stage: d.finalStage, override: d.override })),
              }
            : null,
        );
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status, enrollment]);

  const isOpen = (c: Checkpoint) => enrollment?.windows[c.type]?.is_open === true;
  const open =
    enrollment?.checkpoints.find((c) => c.status === "in_progress" && isOpen(c)) ??
    enrollment?.checkpoints.find((c, i, all) => c.status === "not_started" && isOpen(c) && all.slice(0, i).every((p) => p.status === "submitted" || p.status === "reviewed"));
  const view = overviewState({ enrollment: status, loadingProfile: loading, profileFailed: failed, hasProfile: !!profile });
  const lowest = profile ? bottleneck(profile.scores) : null;
  const average = profile ? profile.scores.reduce((t, s) => t + s.stage, 0) / profile.scores.length : 0;
  // Stages 2 and 3 are answered in writing, so only a next stage of 4 or above needs proof.
  const missingCount = profile ? profile.scores.filter((s) => s.nextStage && needsProof(s.nextStage.stage) && s.nextStage.needs.length > 0).length : 0;

  return (
    <AppShell>
      <PageHeader
        eyebrow={enrollment?.startupName}
        title="Overview"
        description={profile ? `Your profile at ${cpLabel(profile.checkpoint.type)}, scored from your answers and the evidence attached.` : undefined}
        actions={
          open && enrollment ? (
            <Button asChild size="sm" variant={open.status === "in_progress" ? "accent" : "primary"}>
              <Link to={`/founder/assessment/${open.type}`}>
                {open.status === "in_progress" ? "Continue" : "Start"} {cpLabel(open.type)}
              </Link>
            </Button>
          ) : null
        }
      />
      <PageBody>
        {justSubmitted ? (
          <p role="status" className="mb-5 rounded-[8px] border border-ok/30 bg-ok/5 px-4 py-3 text-[13.5px] text-ok">
            Submitted. Your answers are locked and your program manager has them.
          </p>
        ) : null}

        {view === "loading" ? (
          <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>
        ) : view === "error" ? (
          <LoadState
            loading={false}
            error="Your profile could not be loaded."
            onRetry={() => {
              setFailed(false);
              reload();
            }}
          >
            {null}
          </LoadState>
        ) : !profile ? (
          <EmptyState
            icon={LayoutDashboard}
            title="No profile yet"
            body="Your six-dimension profile appears here once you submit your first checkpoint."
            action={
              open ? (
                <Button asChild size="sm">
                  <Link to={`/founder/assessment/${open.type}`}>{open.status === "in_progress" ? "Continue" : "Start"} {cpLabel(open.type)}</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <StatStrip
              stats={[
                { label: "Checkpoint", value: cpLabel(profile.checkpoint.type), hint: profile.checkpoint.status === "reviewed" ? "Reviewed by your manager" : "Awaiting manager review" },
                { label: "Average stage", value: average.toFixed(1), hint: `${bandOf(Math.round(average))} band` },
                { label: "Bottleneck", value: lowest ? DIMENSION_NAME.get(lowest.dimension)! : "—", hint: lowest ? `Stage ${lowest.stage}` : undefined, emphasis: true },
                { label: "Dimensions needing proof", value: missingCount, hint: "To reach the next stage. Proof is required from Stage 4" },
              ]}
            />

            <SectionHeader className="mt-10" eyebrow="Your profile" title="Six dimensions" />
            <p className="mt-3 max-w-[70ch] text-[13.5px] text-muted">
              These are system scores from your submission. Your program manager reviews the evidence and may adjust a stage,
              with a written reason.
            </p>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {profile.scores.map((s) => (
                <article key={s.dimension} className={cn("rounded-[12px] border bg-canvas p-5", s === lowest ? "border-ink" : "border-line")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[17px] font-medium tracking-[-0.02em]">{DIMENSION_NAME.get(s.dimension)}</h3>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {s === lowest ? <Badge tone="accent">Bottleneck</Badge> : null}
                      <StageBadge stage={s.stage} confidence={s.confidence} showBand />
                    </span>
                  </div>

                  <div className="mt-3 flex gap-1" role="img" aria-label={`Stage ${s.stage} of 9`}>
                    {Array.from({ length: 9 }, (_, i) => (
                      <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < s.stage ? BAND_BAR[bandOf(s.stage)] : "bg-line")} />
                    ))}
                  </div>

                  <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
                    <span className="text-ink">{CONFIDENCE_TEXT[s.confidence]}.</span> {s.rationale}
                  </p>
                  {/* Only beside the system score: an override already settles the stage. */}
                  {!s.override && s.unprovenBelow.length ? <p className="mt-2 text-[13.5px] text-warn">{strengthenHint(s.stage, s.unprovenBelow)}</p> : null}
                  {s.contradictions.map((c) => (
                    <p key={c} className="mt-2 text-[13px] text-warn">{c}</p>
                  ))}

                  {s.override ? (
                    <div className="mt-3 rounded-[8px] border border-line bg-subtle p-3 text-[13.5px]">
                      <p className="eyebrow">Adjusted by your program manager</p>
                      <p className="mt-1.5 leading-relaxed">{s.override.justification}</p>
                    </div>
                  ) : null}

                  {s.override ? null : s.nextStage ? (
                    <div className="mt-4 border-t border-line pt-3.5">
                      <p className="eyebrow">To reach Stage {s.nextStage.stage}</p>
                      {!needsProof(s.nextStage.stage) ? (
                        <p className="mt-2 text-[13.5px] text-muted">
                          {PROOF_RULE} Describe it in your answer at the next checkpoint{s.nextStage.needs.length ? `; proof such as ${s.nextStage.needs.join(", ")} helps but is not required` : ""}.
                        </p>
                      ) : s.nextStage.needs.length > 0 ? (
                        <ul className="mt-2 grid gap-1 text-[13.5px]">
                          {s.nextStage.needs.map((n) => (
                            <li key={n} className="flex gap-2">
                              <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink" />
                              Attach: {n}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-[13.5px] text-muted">
                          The proof is already attached. Update your answers at the next checkpoint to claim it.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-4 border-t border-line pt-3.5 text-[13.5px] text-muted">This is the highest stage.</p>
                  )}
                  <div className="mt-4 border-t border-line pt-3.5">
                    <CommentThread
                      enrollmentId={enrollment!.id}
                      dimension={s.dimension}
                      dimensionName={DIMENSION_NAME.get(s.dimension)!}
                      checkpointType={profile.checkpoint.type}
                      comments={comments.filter((c) => c.dimension === s.dimension)}
                      canPost
                      onPosted={reloadComments}
                      collapsed
                    />
                  </div>
                </article>
              ))}
            </div>
            {enrollment ? <StoredProfiles enrollmentId={enrollment.id} /> : null}
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
