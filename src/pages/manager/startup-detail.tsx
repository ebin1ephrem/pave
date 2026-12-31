import { ArrowLeft, ExternalLink, FileText, Link2, X } from "lucide-react";
import { needsProof, PROOF_RULE } from "@/lib/proof-rule";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { DIMENSIONS, type DimensionCode } from "../../../framework/schema";
import { CommentThread } from "@/components/collab/comment-thread";
import { PlanEditor } from "@/components/collab/plan-editor";
import { ReviewControls } from "@/components/collab/review-controls";
import { EmptyState } from "@/components/patterns/empty-state";
import { FilterChips } from "@/components/patterns/filter-chips";
import { CheckpointOpenHint } from "@/components/patterns/no-program";
import { LoadState, Notice } from "@/components/patterns/notice";
import { StageBadge } from "@/components/patterns/stage-badge";
import { StatStrip } from "@/components/patterns/stat-tile";
import { GenerateProfileButton } from "@/components/reports/report-actions";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint, Label, Select, Textarea } from "@/components/ui/input";
import { CHECKPOINT_ORDER, checkpointLabel, enabledCheckpoints, evidenceHref, type CheckpointType, type EvidenceRow } from "@/founder/api";
import { useCheckpoints } from "@/lib/checkpoints";
import { shownRationale } from "@/lib/evidence-wording";
import { useLoad } from "@/lib/use-load";
import { useModal } from "@/lib/modal";
import { cn } from "@/lib/utils";
import { averageStage, bottleneckOf, latestSubmitted, type DimensionResult, type Gap } from "@/manager/compute";
import { listComments, loadPlans, type Comment, type Plan } from "@/manager/collab";
import { overrideHint } from "@/manager/override-hint";
import { addOverride, loadResults, markReviewed, requestEvidence, type StartupResult } from "@/manager/results";
import { DIMENSION_NAME, ISSUE_LABEL, useCanManage } from "@/manager/shared";
import { describeEmails, EmailsNotSent } from "@/ops/api";
import { MIN_JUSTIFICATION } from "@/scoring/engine";
import { VPAF } from "@/scoring/framework";

const EVIDENCE_LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));
const REVIEW: Record<EvidenceRow["review_status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Not reviewed", tone: "neutral" },
  accepted: { label: "Accepted", tone: "ok" },
  weak: { label: "Weak", tone: "warn" },
  rejected: { label: "Rejected", tone: "danger" },
};
const CONFIDENCE = { HIGH: "High confidence", MEDIUM: "Medium confidence", LOW: "Low confidence" } as const;
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function StartupDetail() {
  const { enrollmentId } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const canManage = useCanManage();
  const { data, loading, error, reload } = useLoad(enrollmentId ?? null, async () => {
    const results = await loadResults({ enrollmentId: enrollmentId! }, canManage);
    const ids = results.startups.flatMap((s) => Object.values(s.checkpoints).map((c) => c!.checkpoint.id));
    const [plans, comments] = await Promise.all([loadPlans(ids), listComments(enrollmentId!)]);
    return { ...results, plans, comments };
  });
  const startup = data?.startups[0];
  const [preview, setPreview] = useState<EvidenceRow | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const requested = CHECKPOINT_ORDER.find((t) => t === params.get("checkpoint"));
  const type: CheckpointType | undefined = requested ?? (startup ? latestSubmitted(startup.checkpoints)?.checkpoint.type ?? "benchmark" : undefined);
  const result = type ? startup?.checkpoints[type] : undefined;

  // Jump to the dimension named in the address, e.g. from a cohort grid cell.
  useEffect(() => {
    if (!result || !location.hash) return;
    const el = document.getElementById(location.hash.slice(1));
    el?.scrollIntoView({ block: "start" });
    el?.focus({ preventScroll: true });
  }, [result, location.hash]);

  const onReviewed = async () => {
    if (!result) return;
    try {
      await markReviewed(result.checkpoint.id);
      setNotice({ tone: "ok", text: "Marked as reviewed. The founder sees this on their overview." });
      reload();
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "That did not work." });
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow={startup ? `${startup.programName}${startup.sector ? ` · ${startup.sector}` : ""}` : undefined}
        title={startup?.name ?? "Startup"}
        pageTitle="Startup"
        description={result?.dims ? "Each dimension shows the system score, its rationale and evidence, and any manager override." : undefined}
        actions={
          startup && type ? (
            <>
              <Button asChild size="sm" variant="secondary">
                <Link to={`/manager/startups/${startup.enrollmentId}/assessment/${type}`}>View answers</Link>
              </Button>
              {canManage && result?.dims ? <GenerateProfileButton startup={startup} type={type} /> : null}
              {canManage && result?.checkpoint.status === "submitted" ? <Button size="sm" onClick={() => void onReviewed()}>Mark reviewed</Button> : null}
            </>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        <Link to="/manager" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline">
          <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to cohort
        </Link>
        <LoadState loading={loading} error={error} onRetry={reload}>
          {!startup || !type ? (
            <EmptyState title="Startup not found" body="It may have been deleted, or it is not in a program you can see." action={<Button asChild size="sm" variant="secondary"><Link to="/manager">Back to cohort</Link></Button>} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span className="eyebrow">Checkpoint</span>
                <FilterChips
                  label="Checkpoint"
                  options={enabledCheckpoints(startup.checkpointSetup).map((t) => ({
                    value: t,
                    label: checkpointLabel(t, startup.checkpointSetup),
                    disabled: !startup.checkpoints[t] || startup.checkpoints[t]!.checkpoint.status === "not_started",
                  }))}
                  selected={[type]}
                  onChange={(v) => v[0] && setParams({ checkpoint: v[0] }, { replace: true })}
                />
              </div>
              {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
              {result?.dims ? (
                <>
                  <Scored startup={startup} type={type} authors={data!.authors} comments={data!.comments} onPreview={setPreview} onChanged={reload} canManage={canManage} />
                  <PlanEditor plan={data!.plans[result.checkpoint.id] ?? null} checkpoint={result.checkpoint} dims={result.dims} canManage={canManage} onChanged={reload} />
                </>
              ) : (
                <Unscored gaps={result?.gaps ?? []} status={result?.checkpoint.status ?? "not_started"} canManage={canManage} />
              )}
            </>
          )}
        </LoadState>
      </PageBody>
      {preview ? (
        <Preview
          item={preview}
          onClose={() => setPreview(null)}
          canReview={canManage}
          onReviewed={(status, note) => {
            setPreview({ ...preview, review_status: status, review_note: note || null });
            reload();
          }}
        />
      ) : null}
    </AppShell>
  );
}

function Unscored({ gaps, status, canManage }: { gaps: Gap[]; status: string; canManage: boolean }) {
  return (
    <div className="grid gap-4">
      <Notice tone="info">
        {status === "not_started" ? "Not started yet." : "In progress."} Scores appear once the checkpoint is submitted.
      </Notice>
      {canManage ? <CheckpointOpenHint /> : null}
      {gaps.length ? (
        <Card className="p-5">
          <h2 className="text-[17px] font-medium tracking-[-0.02em]">Claims without proof so far</h2>
          <ul className="mt-3 grid gap-2 text-[13.5px]">
            {gaps.map((g) => (
              <li key={g.questionId} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2 last:border-b-0">
                <span><span className="text-muted">{DIMENSION_NAME[g.dimension]} · </span>{g.questionText}</span>
                <Badge tone={g.issue === "weak" ? "warn" : "danger"}>{ISSUE_LABEL[g.issue]}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function Scored({
  startup,
  type,
  authors,
  comments,
  onPreview,
  onChanged,
  canManage,
}: {
  startup: StartupResult;
  type: CheckpointType;
  authors: Map<string, string>;
  comments: Comment[];
  onPreview: (e: EvidenceRow) => void;
  onChanged: () => void;
  canManage: boolean;
}) {
  const result = startup.checkpoints[type]!;
  const dims = result.dims!;
  const low = bottleneckOf(dims);
  const overrides = DIMENSIONS.filter((d) => dims[d.code].override).length;
  return (
    <>
      <StatStrip
        stats={[
          { label: "Status", value: result.checkpoint.status === "reviewed" ? "Reviewed" : "Submitted", hint: result.checkpoint.submitted_at ? `Submitted ${fmt(result.checkpoint.submitted_at)}` : undefined },
          { label: "Average stage", value: averageStage(dims).toFixed(1) },
          { label: "Bottleneck", value: DIMENSION_NAME[low.dimension], hint: `Stage ${low.finalStage}`, emphasis: true },
          { label: "Overrides", value: overrides, hint: "Dimensions adjusted by a manager" },
        ]}
      />
      <div className="grid gap-4">
        {DIMENSIONS.map((d) => (
          <DimensionCard
            key={d.code}
            startup={startup}
            type={type}
            result={dims[d.code]}
            gaps={result.gaps.filter((g) => g.dimension === d.code)}
            isBottleneck={low.dimension === d.code}
            authors={authors}
            comments={comments.filter((c) => c.dimension === d.code)}
            onPreview={onPreview}
            onChanged={onChanged}
            canManage={canManage}
          />
        ))}
      </div>
    </>
  );
}

function DimensionCard({
  startup,
  type,
  result,
  gaps,
  isBottleneck,
  authors,
  comments,
  onPreview,
  onChanged,
  canManage,
}: {
  startup: StartupResult;
  type: CheckpointType;
  result: DimensionResult;
  gaps: Gap[];
  isBottleneck: boolean;
  authors: Map<string, string>;
  comments: Comment[];
  onPreview: (e: EvidenceRow) => void;
  onChanged: () => void;
  canManage: boolean;
}) {
  const { label: cpLabel } = useCheckpoints();
  const { system, override, staleOverride } = result;
  const code = result.dimension;
  const name = DIMENSION_NAME[code];
  const by = (id: string) => authors.get(id) || "a program manager";

  return (
    <article id={code} tabIndex={-1} aria-labelledby={`${code}-title`} className={cn("scroll-mt-6 rounded-[12px] border bg-canvas p-5 outline-none target:border-ink focus:border-ink", isBottleneck ? "border-ink" : "border-line")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${code}-title`} className="text-[19px] font-medium tracking-[-0.02em]">{name}</h2>
        <span className="flex flex-wrap items-center gap-1.5">
          {isBottleneck ? <Badge tone="accent">Bottleneck</Badge> : null}
          <StageBadge stage={result.finalStage} confidence={system.confidence} showBand />
        </span>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="grid content-start gap-4">
          <div>
            <p className="eyebrow">System score</p>
            <p className="mt-1.5 text-[14px]">
              <span className="font-medium">Stage {system.stage}</span> · {CONFIDENCE[system.confidence]}
              {system.unprovenBelow.length ? <span className="text-muted"> · unbroken to Stage {system.unbrokenStage}</span> : null}
              {system.anchorStage !== null ? <span className="text-muted"> · previous checkpoint Stage {system.anchorStage}</span> : null}
            </p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{shownRationale(system.rationale, result.evidence)}</p>
            {system.contradictions.map((c) => <p key={c} className="mt-1.5 text-[13px] text-warn">{c}</p>)}
          </div>

          {override ? (
            <div className="rounded-[8px] border border-ink bg-subtle p-3.5">
              <p className="eyebrow">Manager override</p>
              <p className="mt-1.5 text-[14px]"><span className="font-medium">Stage {override.manager_stage}</span> · by {by(override.author)}, {fmt(override.created_at)}</p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed">{override.justification}</p>
            </div>
          ) : staleOverride ? (
            <Notice tone="info">
              An earlier override (Stage {staleOverride.manager_stage}, {fmt(staleOverride.created_at)}) was made on a previous system score and no
              longer applies.
            </Notice>
          ) : null}

          <History startup={startup} code={code} current={type} />

          {canManage && result.scoreId ? <OverrideForm result={result} checkpointId={startup.checkpoints[type]!.checkpoint.id} onSaved={onChanged} /> : null}
          {result.overrides.length > 1 ? (
            <details className="text-[13px]">
              <summary className="cursor-pointer text-muted hover:text-ink">All overrides on this dimension ({result.overrides.length})</summary>
              <ul className="mt-2 grid gap-2">
                {result.overrides.map((o) => (
                  <li key={o.id} className="border-l-2 border-line pl-3">
                    Stage {o.manager_stage} · {by(o.author)}, {fmt(o.created_at)}
                    <span className="block text-muted">{o.justification}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>

        <div className="grid content-start gap-4">
          <div>
            <p className="eyebrow">Evidence ({result.evidence.length})</p>
            {result.evidence.length ? (
              <ul className="mt-1.5">
                {result.evidence.map(({ row, carriedFrom, used }) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-line py-2 last:border-b-0">
                    <span className="grid size-7 shrink-0 place-items-center rounded-[6px] bg-subtle text-muted">
                      {row.kind === "file" ? <FileText className="size-3.5" aria-hidden="true" /> : <Link2 className="size-3.5" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <button type="button" onClick={() => onPreview(row)} className="max-w-full cursor-pointer truncate text-left text-[13.5px] font-medium underline-offset-2 hover:underline">
                        {EVIDENCE_LABEL.get(row.evidence_type) ?? row.evidence_type}
                      </button>
                      <span className="block truncate text-[12px] text-muted">
                        {row.kind === "file" ? row.file_name : row.url}
                        {carriedFrom ? ` · from ${cpLabel(carriedFrom)}` : ""}
                        {used ? " · relied on" : ""}
                      </span>
                    </span>
                    <Badge tone={REVIEW[row.review_status].tone}>{REVIEW[row.review_status].label}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[13px] text-muted">No evidence attached.</p>
            )}
          </div>

          <div>
            <p className="eyebrow">Missing evidence</p>
            {system.evidenceMissing.length || system.unprovenNeeds.length || gaps.some((g) => g.issue !== "unproven_below") ? (
              <ul className="mt-1.5 grid gap-1.5 text-[13.5px]">
                {system.evidenceMissing.map((m) => (
                  <li key={m} className="flex gap-2"><span className="mt-[9px] size-1 shrink-0 rounded-full bg-danger" />{m}</li>
                ))}
                {system.unprovenNeeds.map((u) => (
                  <li key={`below-${u.stage}`} className="flex gap-2">
                    <span className="mt-[9px] size-1 shrink-0 rounded-full bg-warn" />
                    <span>Stage {u.stage} has no proof of its own <span className="text-muted">(needs {u.needs.join("; ")})</span></span>
                  </li>
                ))}
                {gaps.filter((g) => g.issue !== "unproven_below").map((g) => (
                  <li key={g.questionId} className="flex gap-2">
                    <span className="mt-[9px] size-1 shrink-0 rounded-full bg-warn" />
                    <span>{ISSUE_LABEL[g.issue]} for “{g.answer}” <span className="text-muted">({g.questionText})</span></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[13px] text-muted">Nothing missing for the stages claimed.</p>
            )}
            {system.nextStage ? (
              <Hint className="mt-2">
                {needsProof(system.nextStage.stage)
                  ? `Stage ${system.nextStage.stage} needs: ${system.nextStage.needs.length ? system.nextStage.needs.join("; ") : "proof already attached, an updated answer"}.`
                  : `Stage ${system.nextStage.stage} needs a real written answer. ${PROOF_RULE}`}
              </Hint>
            ) : null}
          </div>

          {canManage ? <RequestEvidence checkpoint={startup.checkpoints[type]!.checkpoint} dimension={code} onChanged={onChanged} defaultNote={[...system.evidenceMissing, ...gaps.map((g) => g.questionText)].slice(0, 3).join("; ")} /> : null}
        </div>
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <CommentThread
          enrollmentId={startup.enrollmentId}
          dimension={code}
          dimensionName={name}
          checkpointType={type}
          comments={comments}
          canPost={canManage}
          onPosted={onChanged}
          collapsed={comments.length === 0}
        />
      </div>
    </article>
  );
}

function History({ startup, code, current }: { startup: StartupResult; code: DimensionCode; current: CheckpointType }) {
  return (
    <div>
      <p className="eyebrow">Checkpoint history</p>
      <ol className="mt-1.5 flex flex-wrap gap-2">
        {enabledCheckpoints(startup.checkpointSetup).map((t) => {
          const d = startup.checkpoints[t]?.dims?.[code];
          return (
            <li key={t} className={cn("flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-[12.5px]", t === current ? "border-ink" : "border-line")}>
              <span className="text-muted">{checkpointLabel(t, startup.checkpointSetup)}</span>
              {d ? <StageBadge stage={d.finalStage} /> : <span className="text-faint">—</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function OverrideForm({ result, checkpointId, onSaved }: { result: DimensionResult; checkpointId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState(String(result.finalStage));
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `ov-${result.dimension}`;
  const short = why.trim().length < MIN_JUSTIFICATION;
  const hint = overrideHint(Number(stage), result);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addOverride({ scoreId: result.scoreId!, checkpointId, dimension: result.dimension, managerStage: Number(stage), justification: why });
      setOpen(false);
      setWhy("");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div>
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{result.override ? "Change override" : "Override stage"}</Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-[8px] border border-line p-3.5">
      <p className="text-[13px] text-muted">The system score (Stage {result.system.stage}) is kept. Your override is recorded beside it with your name and the date.</p>
      {result.system.unprovenBelow.length ? (
        <p className="text-[13px]">
          To lower this to the unbroken stage, choose Stage {result.system.unbrokenStage}.{" "}
          {stage !== String(result.system.unbrokenStage) ? (
            <button type="button" className="underline underline-offset-2" onClick={() => setStage(String(result.system.unbrokenStage))}>
              Use Stage {result.system.unbrokenStage}
            </button>
          ) : null}
        </p>
      ) : null}
      <div>
        <Label htmlFor={`${id}-stage`}>Stage</Label>
        <Select id={`${id}-stage`} className="field-sm w-auto" value={stage} onChange={(e) => setStage(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => <option key={s} value={s}>Stage {s}</option>)}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-why`}>Justification</Label>
        <Textarea id={`${id}-why`} className="min-h-[90px]" value={why} onChange={(e) => setWhy(e.target.value)} aria-describedby={`${id}-count`} placeholder="What did you see that the system score does not reflect?" />
        <p id={`${id}-count`} className={cn("mt-1 text-[12px] tabular-nums", short ? "text-muted" : "text-ok")}>
          {why.trim().length} / {MIN_JUSTIFICATION} characters minimum
        </p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" type="submit" disabled={busy || short || Number(stage) === result.finalStage}>{busy ? "Saving…" : "Save override"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
      </div>
    </form>
  );
}

function RequestEvidence({ checkpoint, dimension, defaultNote, onChanged }: { checkpoint: { id: string; status: string }; dimension: DimensionCode; defaultNote: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(defaultNote ? `Please attach: ${defaultNote}` : "");
  const locked = checkpoint.status === "submitted" || checkpoint.status === "reviewed";
  const [reopen, setReopen] = useState(locked);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const id = `req-${dimension}`;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const emails = await requestEvidence({ checkpointId: checkpoint.id, dimensionName: DIMENSION_NAME[dimension], note, reopen: locked && reopen });
      setResult({ tone: "ok", text: `${locked && reopen ? "Reopened and requested" : "Requested"}. ${describeEmails(emails)}` });
      setOpen(false);
      onChanged();
    } catch (err) {
      if (err instanceof EmailsNotSent) {
        // Reopened all the same: refresh so the checkpoint shows as open again.
        setResult({ tone: "error", text: err.message });
        setOpen(false);
        onChanged();
      } else {
        setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not work." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {open ? (
        <form onSubmit={onSubmit} className="grid gap-3 rounded-[8px] border border-line p-3.5">
          <div>
            <Label htmlFor={`${id}-note`}>Note to the founders</Label>
            <Textarea id={`${id}-note`} className="min-h-[76px]" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {locked ? (
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-[3px] accent-[#151515]" checked={reopen} onChange={(e) => setReopen(e.target.checked)} />
              <span>Reopen the checkpoint so they can add it. It is submitted, so otherwise they cannot.</span>
            </label>
          ) : null}
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={busy}>{busy ? "Sending…" : "Send request"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Request evidence</Button>
      )}
      {result ? <div className="mt-2"><Notice tone={result.tone}>{result.text}</Notice></div> : null}
    </div>
  );
}

function Preview({
  item,
  onClose,
  canReview,
  onReviewed,
}: {
  item: EvidenceRow;
  onClose: () => void;
  canReview: boolean;
  onReviewed: (status: EvidenceRow["review_status"], note: string) => void;
}) {
  const [href, setHref] = useState<string | null | undefined>(undefined);
  const close = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  // Focus kept inside, page behind inert and not scrolling, Escape closes, focus back to the opener.
  useModal(dialog, onClose, close);
  useEffect(() => {
    let cancelled = false;
    evidenceHref(item).then((h) => !cancelled && setHref(h)).catch(() => !cancelled && setHref(null));
    return () => {
      cancelled = true;
    };
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = (item.file_name ?? item.url ?? "").toLowerCase();
  const isImage = item.kind === "file" && /\.(png|jpe?g|webp|gif)$/.test(name);
  const isPdf = item.kind === "file" && name.endsWith(".pdf");

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" onClick={onClose}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="preview-title" className="flex h-full w-full max-w-[720px] flex-col bg-canvas shadow-[var(--shadow-lifted)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-line p-5">
          <div className="min-w-0">
            <p className="eyebrow">{EVIDENCE_LABEL.get(item.evidence_type) ?? item.evidence_type}</p>
            <h2 id="preview-title" className="mt-1 truncate text-[17px] font-medium tracking-[-0.02em]">{item.file_name ?? item.url}</h2>
            <span className="mt-2 inline-flex"><Badge tone={REVIEW[item.review_status].tone}>{REVIEW[item.review_status].label}</Badge></span>
            {item.review_note ? <p className="mt-2 text-[13px] text-muted">“{item.review_note}”</p> : null}
          </div>
          <button ref={close} type="button" onClick={onClose} aria-label="Close preview" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[6px] border border-line hover:bg-subtle">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-subtle p-5">
          {href === undefined ? (
            <p className="text-[14px] text-muted">Loading…</p>
          ) : href === null ? (
            <Notice tone="error">This file could not be opened. It may have been removed.</Notice>
          ) : isImage ? (
            <img src={href} alt={`Evidence: ${item.file_name}`} className="mx-auto max-h-full max-w-full rounded-[8px] border border-line bg-white" />
          ) : isPdf ? (
            <iframe src={href} title={`Evidence: ${item.file_name}`} className="h-full min-h-[70vh] w-full rounded-[8px] border border-line bg-white" />
          ) : (
            <div className="grid gap-3">
              <p className="text-[14px] text-muted">
                {item.kind === "link" ? "This evidence is a link to another site, so it opens in a new tab." : "This file type cannot be previewed here."}
              </p>
              <p className="break-all text-[13px]">{item.kind === "link" ? item.url : item.file_name}</p>
            </div>
          )}
        </div>
        {canReview ? (
          <div className="border-t border-line p-5">
            <ReviewControls key={item.id} item={item} onSaved={onReviewed} />
          </div>
        ) : null}
        {href ? (
          <div className="border-t border-line p-4">
            <Button asChild size="sm">
              <a href={href} target="_blank" rel="noopener noreferrer">Open in new tab <ExternalLink className="size-3.5" aria-hidden="true" /></a>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
