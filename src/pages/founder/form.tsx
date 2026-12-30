import { ArrowLeft, ArrowRight, Check, ExternalLink, FileText, Link2, Lock, Paperclip, TriangleAlert, X } from "lucide-react";
import { needsProof, PROOF_RULE } from "@/lib/proof-rule";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { DIMENSIONS, type DimensionCode } from "../../../framework/schema";
import { useSession } from "@/auth/session";
import { CommentThread } from "@/components/collab/comment-thread";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState } from "@/components/patterns/notice";
import { ProgressMeter } from "@/components/patterns/progress-meter";
import { WhoToContact } from "@/components/patterns/who-to-contact";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label, Select, Textarea } from "@/components/ui/input";
import { SUBMIT_GATE } from "@/content/app-copy";
import { SubmitConfirm } from "@/founder/submit-confirm";
import { questionsLeft, submitGate } from "@/founder/submit-gate";
import { createAutosave, makeResponseSaver, prepareSubmit, shouldWarnOnLeave, statusText, submitBlockReason } from "@/founder/autosave";
import { formAccess } from "@/founder/form-access";
import { computeProgress, detailLabelNote, isAnswered, NO_DETAIL_HINT, noDetailLine } from "@/founder/progress";
import { addFileEvidence, addLinkEvidence, ACCEPTED_FILE_TYPES, CHECKPOINT_ORDER, checkFile, evidenceHref, loadCheckpointData, loadEnrollment, loadEnrollmentById, removeEvidence, saveResponse, submitCheckpoint, type Checkpoint, type CheckpointType, type Enrollment, type EvidenceRow, type ResponseRow } from "@/founder/api";
import { cn } from "@/lib/utils";
import { listComments, type Comment } from "@/manager/collab";
import type { CarryStatus } from "@/scoring/engine";
import { QUESTIONS, VPAF } from "@/scoring/framework";
import { useCheckpoints } from "@/lib/checkpoints";

type Question = (typeof QUESTIONS.questions)[number];

const EVIDENCE_LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));
const REVIEW_BADGE = {
  pending: { label: "Not reviewed yet", tone: "neutral" },
  accepted: { label: "Accepted", tone: "ok" },
  weak: { label: "Weak", tone: "warn" },
  rejected: { label: "Rejected", tone: "danger" },
} as const;

const blank = (questionId: string): ResponseRow => ({ question_id: questionId, option_id: null, narrative: null, carry_status: null });

/** Shown to a manager under Submit while nothing is answered. A founder sees how many questions are left. */
export const NOTHING_ANSWERED = "Answer at least one question to submit.";

/** The six-step assessment. A manager can open it for any startup they manage and fill it in on the founder's behalf. */
export default function FounderForm({
  asManager = false,
  initialLoadState = "loading",
}: {
  asManager?: boolean;
  /** For tests: the load state to render first. */
  initialLoadState?: "loading" | "error";
}) {
  const { label: cpLabel } = useCheckpoints();
  const { type, enrollmentId } = useParams();
  const navigate = useNavigate();
  const { user, programId } = useSession();
  const checkpointType = CHECKPOINT_ORDER.find((t) => t === type) as CheckpointType | undefined;

  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [responses, setResponses] = useState<Record<string, ResponseRow>>({});
  const [evidence, setEvidence] = useState<EvidenceRow[]>([]);
  const [previous, setPrevious] = useState<{ responses: Record<string, ResponseRow>; evidence: EvidenceRow[] } | null>(null);
  const [step, setStep] = useState(0);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing" | "off" | "error">(initialLoadState);
  /** Bumped by "Try again" after a failed load, to load again. */
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  /** A question to bring into view once its step is shown (from the "Before you submit" list). */
  const [focusQuestion, setFocusQuestion] = useState<string | null>(null);
  const reloadComments = useCallback(() => {
    if (enrollment) listComments(enrollment.id).then(setComments).catch(() => undefined);
  }, [enrollment]);
  useEffect(() => reloadComments(), [reloadComments]);
  /** Evidence slots with an upload running or a link typed but not added yet. */
  const evidenceActive = useRef(new Set<string>());
  // "Not yet" (or Escape) on the submit confirmation puts focus back on Submit.
  const submitButton = useRef<HTMLButtonElement>(null);
  const focusSubmit = useRef(false);
  useEffect(() => {
    if (!confirming && focusSubmit.current) {
      focusSubmit.current = false;
      submitButton.current?.focus();
    }
  }, [confirming]);

  const checkpoint: Checkpoint | undefined = enrollment?.checkpoints.find((c) => c.type === checkpointType);
  const priorCheckpoint = useMemo(() => {
    if (!enrollment || !checkpointType) return undefined;
    const earlier = CHECKPOINT_ORDER.slice(0, CHECKPOINT_ORDER.indexOf(checkpointType)).reverse();
    return earlier.map((t) => enrollment.checkpoints.find((c) => c.type === t)).find((c) => c && c.status !== "not_started" && c.status !== "in_progress");
  }, [enrollment, checkpointType]);
  const needsPrior = checkpointType !== undefined && checkpointType !== "benchmark";
  const blocked = needsPrior && enrollment !== null && !priorCheckpoint;
  const submitted = checkpoint ? checkpoint.status === "submitted" || checkpoint.status === "reviewed" : false;
  // Founders can only write while their manager has the checkpoint open. Managers are not bound by the window.
  const windowOpen = asManager || (checkpointType ? enrollment?.windows[checkpointType]?.is_open === true : false);
  // A Merstra admin cannot open the Startups list, so their way back is the startup's own page.
  // They only read: the database refuses their answers, evidence, comments and submissions.
  const adminView = asManager && user?.role === "merstra_admin";
  const access = formAccess({ asManager, adminView, submitted, windowOpen });
  const locked = access.locked;
  const home = adminView ? `/manager/startups/${enrollmentId}` : asManager ? "/manager/startups" : "/founder";

  useEffect(() => {
    if (!checkpointType || (asManager ? !enrollmentId : !programId)) return;
    let cancelled = false;
    (async () => {
      try {
        const e = asManager ? await loadEnrollmentById(enrollmentId!) : await loadEnrollment(programId!);
        if (cancelled) return;
        const cp = e?.checkpoints.find((c) => c.type === checkpointType);
        if (e && !cp) return setLoadState("off");
        if (!e || !cp) return setLoadState("missing");
        const data = await loadCheckpointData(cp.id);
        const earlier = CHECKPOINT_ORDER.slice(0, CHECKPOINT_ORDER.indexOf(checkpointType)).reverse();
        const prior = earlier.map((t) => e.checkpoints.find((c) => c.type === t)).find((c) => c && (c.status === "submitted" || c.status === "reviewed"));
        const priorData = prior ? await loadCheckpointData(prior.id) : null;
        if (cancelled) return;
        const map = Object.fromEntries(data.responses.map((r) => [r.question_id, r]));
        setEnrollment(e);
        setResponses(map);
        setEvidence(data.evidence);
        setPrevious(priorData ? { responses: Object.fromEntries(priorData.responses.map((r) => [r.question_id, r])), evidence: priorData.evidence } : null);
        // Resume at the first dimension that still has an unanswered question.
        const firstOpen = DIMENSIONS.findIndex((d) => QUESTIONS.questions.some((q) => q.dimension === d.code && !isAnswered(map[q.id])));
        setStep(firstOpen === -1 ? 0 : firstOpen);
        setLoadState("ready");
      } catch {
        if (!cancelled) setLoadState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [programId, checkpointType, asManager, enrollmentId, attempt]);

  // One save queue per checkpoint. It saves choices at once and typing after a pause, one save per
  // question at a time, retries failures, and reports a single status.
  const checkpointId = checkpoint?.id;
  const queue = useMemo(
    () =>
      createAutosave<ResponseRow>({
        save: checkpointId ? makeResponseSaver(checkpointId, asManager, saveResponse) : () => Promise.reject(new Error("No checkpoint loaded.")),
      }),
    [checkpointId, asManager],
  );
  const save = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);

  // Save anything still waiting when the form closes. Retry when the browser comes back online.
  useEffect(() => {
    queue.open();
    const online = () => queue.online();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      queue.close();
    };
  }, [queue]);

  // Ask before closing or reloading the tab while work could be lost.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!shouldWarnOnLeave(queue.snapshot(), evidenceActive.current.size)) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [queue]);

  const setEvidenceActive = useCallback((id: string, active: boolean) => {
    if (active) evidenceActive.current.add(id);
    else evidenceActive.current.delete(id);
  }, []);

  const latest = useRef(responses);
  latest.current = responses;

  /** Updates an answer locally and hands it to the save queue: at once for choices, after a pause for typing. */
  const update = useCallback(
    (questionId: string, patch: Partial<ResponseRow>, debounce = false) => {
      const next = { ...(latest.current[questionId] ?? blank(questionId)), ...patch, entered_by_manager: asManager };
      latest.current = { ...latest.current, [questionId]: next };
      setResponses(latest.current);
      queue.change(questionId, next, debounce);
    },
    [queue, asManager],
  );

  const progress = useMemo(
    () => computeProgress({ responses, evidence, previousEvidence: previous?.evidence ?? null }),
    [responses, evidence, previous],
  );

  // Founders answer every question before submitting; a manager may submit a partial set (submit-gate.ts).
  const gate = submitGate({ asManager, progress });
  /** Unanswered questions are marked only once the founder has tried to submit or asked for the first one. */
  const [marking, setMarking] = useState(false);
  /** Read out by screen readers after either of those. */
  const [announcement, setAnnouncement] = useState("");
  // An answer cleared while "Submit and lock?" is open takes the question back.
  useEffect(() => {
    if (gate.left > 0) setConfirming(false);
  }, [gate.left]);

  // After jumping to a question from the "Before you submit" list: scroll to it and move focus to
  // its heading, so keyboard and screen-reader users land on it too.
  useEffect(() => {
    if (!focusQuestion) return;
    const heading = document.getElementById(`q-${focusQuestion}-label`);
    if (!heading) return;
    heading.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
    setFocusQuestion(null);
  }, [focusQuestion, step]);

  const listPath = adminView ? `/manager/startups/${enrollmentId}` : asManager ? "/manager/startups" : "/founder/assessment";
  if (!checkpointType || user?.preview) return <Navigate to={listPath} replace />;

  const title = `${cpLabel(checkpointType)} assessment`;
  const shell = (body: React.ReactNode) => (
    <AppShell>
      <PageHeader eyebrow={enrollment?.startupName} title={title} />
      <PageBody>{body}</PageBody>
    </AppShell>
  );

  if (loadState === "loading") return shell(<p className="text-[14px] text-muted" aria-busy="true">Loading your assessment…</p>);
  if (loadState === "error") {
    const retry = () => {
      setLoadState("loading");
      setAttempt((n) => n + 1);
    };
    return shell(
      <LoadState loading={false} error="The assessment could not be loaded." onRetry={retry}>
        {null}
      </LoadState>,
    );
  }
  if (loadState === "off") {
    return shell(
      <EmptyState
        title={`This program does not run a ${cpLabel(checkpointType)}`}
        body={asManager ? "It is switched off on the Checkpoints page. Anything entered earlier is kept and shows again if it is switched back on." : "Your program manager has switched it off. Go back to your overview to see what is open."}
      />,
    );
  }
  if (loadState === "missing" || !checkpoint || !enrollment) {
    return shell(<EmptyState title="No assessment found" body={adminView ? "This startup could not be found. It may have been deleted." : asManager ? "This startup is not in a program you manage." : <>Your startup is not enrolled in this program. <WhoToContact ask="Ask your program manager to check your invitation" /></>} />);
  }
  if (blocked) {
    return shell(
      <EmptyState
        icon={Lock}
        title={`${cpLabel(checkpointType)} is not open yet`}
        body="Submit the earlier checkpoint first. This one can be filled in after that, once it is open."
        action={<Button asChild size="sm" variant="secondary"><Link to={listPath}>Back</Link></Button>}
      />,
    );
  }

  const dimension = DIMENSIONS[step]!;
  const questions = QUESTIONS.questions.filter((q) => q.dimension === dimension.code);
  const totals = { answered: progress.answered, total: progress.total, missing: progress.needProof };
  const isLast = step === DIMENSIONS.length - 1;
  const blockReason = submitBlockReason(save);
  const nothingAnswered = totals.answered === 0;
  const meter = (
    <ProgressMeter
      className="w-[180px]"
      value={totals.answered}
      max={totals.total}
      label="Questions answered"
      text={`${totals.answered} of ${totals.total} answered`}
    />
  );
  const goToQuestion = (questionId: string, toStep: number) => {
    setConfirming(false);
    setStep(toStep);
    setFocusQuestion(questionId);
  };

  const onSubmitPressed = () => {
    if (gate.left === 0) return setConfirming(true);
    setMarking(true);
    setAnnouncement(`${questionsLeft(gate.left)}. ${SUBMIT_GATE.marked}`);
  };
  const goToFirstUnanswered = () => {
    if (!gate.first) return;
    setMarking(true);
    setAnnouncement(`${gate.first.dimensionName}, question ${gate.first.number}. ${SUBMIT_GATE.mark}.`);
    goToQuestion(gate.first.id, gate.first.step);
  };

  const onSubmit = async () => {
    setSubmitError(null);
    try {
      // Every answer must be saved before the checkpoint locks. Failed saves block submitting.
      if (await prepareSubmit(queue)) return setConfirming(false);
      // Checked again on the answers as they are now: one may have been cleared while saving.
      const now = computeProgress({ responses: latest.current, evidence, previousEvidence: previous?.evidence ?? null });
      if (submitGate({ asManager, progress: now }).left > 0) return setConfirming(false);
      await submitCheckpoint(checkpoint.id);
      navigate(home, { state: { submitted: checkpointType } });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Submitting failed. Try again.");
      setConfirming(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow={enrollment.startupName}
        title={title}
        description={access.description}
        actions={
          locked ? (
            <span className="flex flex-wrap items-center justify-end gap-3">
              {meter}
              <Badge tone={submitted ? "dark" : "faint"}><Lock className="size-3" aria-hidden="true" /> {access.badge}</Badge>
            </span>
          ) : (
            <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
              {meter}
              {/* The count lives in the meter, so the status says only how saving is going. */}
              <span role="status" aria-live="polite" className={cn("max-w-[42ch] text-right text-[12.5px]", save.failed ? "text-danger" : "text-muted")}>
                {save.status === "idle" ? "" : statusText(save, totals)}
              </span>
              {save.failed ? (
                <Button size="sm" variant="secondary" onClick={() => queue.retry()}>Retry</Button>
              ) : null}
            </span>
          )
        }
      />

      <PageBody className="mx-auto max-w-[900px]">
        <nav aria-label="Dimensions" className="scrollbar-hidden -mx-5 mb-6 overflow-x-auto px-5 lg:mx-0 lg:px-0">
          <ol className="flex min-w-max gap-2 lg:grid lg:min-w-0 lg:grid-cols-6">
            {progress.dimensions.map((p, i) => {
              const done = p.answered === p.total;
              return (
                <li key={p.code}>
                  <button
                    type="button"
                    onClick={() => { setStep(i); setConfirming(false); window.scrollTo({ top: 0 }); }}
                    aria-current={i === step ? "step" : undefined}
                    className={cn(
                      "w-[132px] cursor-pointer rounded-[12px] border bg-canvas p-3 text-left transition-colors duration-200 lg:w-full",
                      i === step ? "border-ink" : "border-line hover:border-line-strong",
                    )}
                  >
                    <span className="flex items-center justify-between">
                      <span className="font-display text-[12px] font-medium text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                      {done ? <Check className="size-3.5 text-ok" aria-label="All answered" /> : null}
                    </span>
                    <span className="mt-1.5 block truncate text-[13.5px] font-medium tracking-[-0.01em]">{p.name}</span>
                    <span className="mt-0.5 block text-[11.5px] text-muted tabular-nums">
                      {p.answered}/{p.total} answered{p.needProof ? ` · ${p.needProof} need proof` : ""}
                    </span>
                    <ProgressMeter className="mt-2" slim decorative value={p.answered} max={p.total} label={`${p.name} answered`} />
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="mb-5">
          <p className="eyebrow">Step {step + 1} of 6</p>
          <h2 className="display-md mt-2">{dimension.name}</h2>
          <p className="mt-2 max-w-[62ch] text-[14px] text-muted">
            {VPAF.dimensions.find((d) => d.code === dimension.code)?.tracks.replace(/^./, (c) => c.toUpperCase())}
          </p>
        </div>

        <div className="grid gap-4">
          {questions.map((q, i) => (
            <QuestionCard
              key={q.id}
              index={i + 1}
              question={q}
              response={responses[q.id]}
              evidence={evidence.filter((e) => e.question_id === q.id)}
              previous={previous ? { response: previous.responses[q.id], evidence: previous.evidence.filter((e) => e.question_id === q.id), label: priorCheckpoint ? cpLabel(priorCheckpoint.type) : "previous checkpoint" } : null}
              locked={locked}
              noDetail={!locked && progress.noDetailIds.includes(q.id)}
              unanswered={marking && !locked && !isAnswered(responses[q.id])}
              canResubmit={submitted && !asManager}
              enrollment={enrollment}
              checkpointId={checkpoint.id}
              onChange={update}
              onEvidenceActive={setEvidenceActive}
              onEvidenceAdded={(item) => setEvidence((all) => [...all, item])}
              onEvidenceRemoved={(id) => setEvidence((all) => all.filter((e) => e.id !== id))}
            />
          ))}
        </div>

        <div className="mt-4 rounded-[12px] border border-line bg-canvas p-4 sm:p-5">
          <CommentThread
            key={dimension.code}
            enrollmentId={enrollment.id}
            dimension={dimension.code}
            dimensionName={dimension.name}
            checkpointType={checkpointType}
            comments={comments.filter((c) => c.dimension === dimension.code)}
            canPost={access.canComment}
            onPosted={reloadComments}
          />
        </div>

        {isLast && !locked ? (
          <section aria-labelledby="review-heading" className="mt-6 rounded-[12px] border border-line bg-canvas p-5">
            <p className="eyebrow">Before you submit</p>
            <h3 id="review-heading" className="mt-2 text-[17px] font-medium tracking-[-0.02em]">
              {totals.answered} of {totals.total} questions answered
              {totals.missing ? `, ${totals.missing} without proof` : ""}
            </h3>
            {progress.noDetail ? (
              <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-warn">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {noDetailLine(progress.noDetail)} {progress.dimensions.filter((d) => d.noDetail).map((d) => `${d.name} (${d.noDetail})`).join(", ")}.
                </span>
              </p>
            ) : null}
            <p className="mt-1.5 text-[13px] text-muted">{PROOF_RULE}</p>
            <ul className="mt-3 grid gap-1.5 text-[13.5px] sm:grid-cols-2">
              {progress.dimensions.map((p) => (
                <li key={p.code} className="flex justify-between gap-3 border-b border-line py-1.5">
                  <span>{p.name}</span>
                  <span className="text-muted tabular-nums">
                    {p.answered}/{p.total}{p.needProof ? ` · ${p.needProof} need proof` : ""}
                  </span>
                </li>
              ))}
            </ul>
            {progress.unanswered.length ? (
              <div className="mt-4">
                <p id="unanswered-heading" className="text-[13px] font-medium">Not answered yet</p>
                <ul aria-labelledby="unanswered-heading" className="mt-2 grid gap-2">
                  {progress.dimensions
                    .filter((d) => d.answered < d.total)
                    .map((d) => (
                      <li key={d.code} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
                        <span className="min-w-[9ch] text-muted">{d.name}</span>
                        {progress.unanswered
                          .filter((u) => u.dimension === d.code)
                          .map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => goToQuestion(u.id, u.step)}
                              className="pill h-8 cursor-pointer px-3 text-[12.5px] tabular-nums transition-colors duration-[180ms] hover:border-ink hover:text-ink max-sm:min-h-11"
                            >
                              <span className="sr-only">{d.name}, </span>Question {u.number}
                            </button>
                          ))}
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            <Hint className="mt-3">
              {asManager
                ? "Unanswered questions are recorded as unanswered. An answer without proof counts for less. Submitting locks this checkpoint; only your program manager can reopen it."
                : SUBMIT_GATE.rule}
            </Hint>
            {submitError ? <p role="alert" className="mt-3 text-[13px] text-danger">{submitError}</p> : null}
          </section>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" disabled={step === 0} onClick={() => { setStep(step - 1); setConfirming(false); window.scrollTo({ top: 0 }); }}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Back
          </Button>
          {!isLast ? (
            <Button onClick={() => { setStep(step + 1); window.scrollTo({ top: 0 }); }}>
              Next: {DIMENSIONS[step + 1]!.name} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          ) : locked ? (
            <Button asChild><Link to={home}>{adminView ? "Back to startup" : asManager ? "Back to startups" : submitted ? "View your profile" : "Back to overview"}</Link></Button>
          ) : confirming ? (
            <SubmitConfirm
              onCancel={() => {
                focusSubmit.current = true;
                setConfirming(false);
              }}
              onConfirm={() => void onSubmit()}
              noDetail={progress.noDetail}
            />
          ) : (
            // For a founder with questions left it is aria-disabled, not disabled: it stays reachable by keyboard,
            // says why, and pressing it marks what is missing instead of submitting.
            <Button
              ref={submitButton}
              variant="accent"
              disabled={asManager && nothingAnswered}
              aria-disabled={gate.left > 0 || undefined}
              aria-describedby={gate.left > 0 ? "submit-left" : nothingAnswered || blockReason ? "submit-reasons" : undefined}
              className={gate.left > 0 ? "cursor-not-allowed opacity-50" : undefined}
              onClick={onSubmitPressed}
            >
              Submit {cpLabel(checkpointType)}
            </Button>
          )}
        </div>
        {isLast && !locked && (gate.left > 0 || nothingAnswered || blockReason) ? (
          // Why Submit is disabled or will not go ahead, right under the button.
          <div id="submit-reasons" className="mt-2 grid justify-items-end gap-1 text-right text-[13px]">
            {asManager && nothingAnswered ? <p className="text-muted">{NOTHING_ANSWERED}</p> : null}
            {gate.left > 0 ? (
              <>
                <p id="submit-left" className="text-muted tabular-nums">{questionsLeft(gate.left)}</p>
                <Button size="sm" variant="secondary" className="max-sm:min-h-11" onClick={goToFirstUnanswered}>{SUBMIT_GATE.jump}</Button>
              </>
            ) : null}
            {blockReason ? <p role="alert" className="text-danger">{blockReason}</p> : null}
          </div>
        ) : null}
        {/* Always on the page, so a change in it is read out whichever step is showing. */}
        <p id="submit-announce" role="status" className="sr-only">{announcement}</p>
      </PageBody>
    </AppShell>
  );
}

function QuestionCard({
  index,
  question,
  response,
  evidence,
  previous,
  locked,
  noDetail,
  unanswered,
  canResubmit,
  enrollment,
  checkpointId,
  onChange,
  onEvidenceActive,
  onEvidenceAdded,
  onEvidenceRemoved,
}: {
  index: number;
  question: Question;
  response: ResponseRow | undefined;
  evidence: EvidenceRow[];
  previous: { response: ResponseRow | undefined; evidence: EvidenceRow[]; label: string } | null;
  locked: boolean;
  /** A Stage 2 or 3 answer that would not count as it stands (progress.noDetailIds); false once locked. */
  noDetail: boolean;
  /** Mark it as not answered yet: only once the founder has tried to submit or asked for the first one. */
  unanswered: boolean;
  canResubmit: boolean;
  enrollment: Enrollment;
  checkpointId: string;
  onChange: (questionId: string, patch: Partial<ResponseRow>, debounce?: boolean) => void;
  onEvidenceActive: (id: string, active: boolean) => void;
  onEvidenceAdded: (item: EvidenceRow) => void;
  onEvidenceRemoved: (id: string) => void;
}) {
  const selected = question.options.find((o) => o.id === response?.option_id);
  const priorOption = question.options.find((o) => o.id === previous?.response?.option_id);
  const carry = response?.carry_status ?? null;
  // At Midline and Endline, a question with an earlier answer must be confirmed before it can be edited.
  const mustConfirm = !!priorOption && !carry && !selected;
  const carriedEvidence = carry === "lost" ? [] : (previous?.evidence ?? []);
  const hasProof = evidence.length + carriedEvidence.length > 0;
  // Stages 2 and 3 are answered in writing: no "Evidence missing" there, but an attachment is still shown.
  const proofRequired = !!selected && needsProof(selected.stage);
  const showProof = proofRequired || (!!selected && (selected.stage ?? 0) > 1 && hasProof);
  // After submission, proof a manager marked weak or rejected can be replaced; answers stay locked.
  const resubmit = canResubmit && evidence.some((e) => e.review_status === "weak" || e.review_status === "rejected");
  const name = `q-${question.id}`;

  const setCarry = (status: CarryStatus) => {
    if (status === "still_true") {
      onChange(question.id, { carry_status: status, option_id: previous?.response?.option_id ?? null, narrative: previous?.response?.narrative ?? null });
    } else {
      onChange(question.id, { carry_status: status, option_id: null });
    }
  };

  return (
    <article className={cn("rounded-[12px] border bg-canvas p-4 sm:p-5", unanswered ? "border-warn" : "border-line")} aria-labelledby={`${name}-label`}>
      <div className="flex flex-wrap items-start gap-2">
        <p className="mr-auto font-display text-[12px] font-medium text-muted tabular-nums">{String(index).padStart(2, "0")}</p>
        {response?.entered_by_manager ? <Badge>Entered by manager</Badge> : null}
        {showProof ? (
          hasProof ? (
            <Badge tone="ok"><Paperclip className="size-3" aria-hidden="true" /> Evidence attached</Badge>
          ) : (
            <Badge tone="warn">Evidence missing</Badge>
          )
        ) : null}
      </div>
      {/* Focusable from script only, so "Before you submit" can bring a question into view. */}
      <h3 id={`${name}-label`} tabIndex={-1} aria-describedby={unanswered ? `${name}-unanswered` : undefined} className="mt-1.5 scroll-mt-24 text-[17px] leading-[1.3] font-medium tracking-[-0.02em]">{question.text}</h3>
      {unanswered ? (
        <p id={`${name}-unanswered`} className="mt-1.5 flex items-start gap-1.5 text-[13px] font-medium text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {carry === "lost" ? SUBMIT_GATE.markLost : SUBMIT_GATE.mark}
        </p>
      ) : null}
      {question.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{question.why}</p> : null}

      {priorOption ? (
        <div className="mt-4 rounded-[8px] border border-line bg-subtle p-3.5">
          <p className="eyebrow">Your {previous!.label} answer</p>
          <p className="mt-1.5 text-[14px]">{priorOption.label}</p>
          {previous!.evidence.length ? (
            <p className="mt-1 text-[12.5px] text-muted">
              {previous!.evidence.length} piece{previous!.evidence.length > 1 ? "s" : ""} of evidence attached then
              {carry === "lost" ? " (marked as lost)" : ", still counted now"}
            </p>
          ) : null}
          <fieldset className="mt-3" disabled={locked}>
            <legend className="text-[13px] font-medium">Is this still the case?</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([["still_true", "Still true"], ["changed", "Changed"], ["lost", "Lost"]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={carry === value}
                  onClick={() => setCarry(value)}
                  className={cn(
                    "pill h-8 cursor-pointer px-3 text-[12.5px] transition-colors duration-[180ms] disabled:cursor-not-allowed disabled:opacity-60",
                    carry === value ? "border-ink bg-ink text-white" : "hover:border-ink hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          {carry === "lost" ? (
            <Hint className="mt-2">Explain below what was lost and when. Your earlier stage stays until you explain the loss; once you do, it can go down.</Hint>
          ) : null}
        </div>
      ) : null}

      <fieldset className="mt-4" disabled={locked || mustConfirm}>
        <legend className="sr-only">{question.text}</legend>
        {mustConfirm ? <Hint className="mb-2">Choose above before changing your answer.</Hint> : null}
        <div className="grid gap-2">
          {question.options.map((o) => {
            const on = response?.option_id === o.id;
            return (
              <label
                key={o.id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[8px] border px-3.5 py-3 text-[14.5px] leading-snug transition-colors duration-[180ms]",
                  on ? "border-ink bg-subtle" : "border-line hover:border-line-strong",
                  (locked || mustConfirm) && "cursor-not-allowed opacity-70",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  className="mt-[3px] size-4 shrink-0 accent-[#151515]"
                  checked={on}
                  onChange={() => onChange(question.id, { option_id: o.id })}
                />
                <span>{o.label}</span>
              </label>
            );
          })}
        </div>
        {selected && !locked ? (
          <button
            type="button"
            className="mt-2 cursor-pointer text-[12.5px] text-muted underline-offset-2 hover:text-ink hover:underline max-sm:min-h-11"
            onClick={() => onChange(question.id, { option_id: null })}
          >
            Clear answer
          </button>
        ) : null}
      </fieldset>

      <div className="mt-4">
        {noDetail ? (
          <p id={`${name}-no-detail`} className="mb-2 flex items-start gap-1.5 text-[13px] text-warn">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span><span className="font-medium">Will not count yet: </span>{NO_DETAIL_HINT}</span>
          </p>
        ) : null}
        <Label htmlFor={`${name}-note`}>
          {carry === "lost" ? "What was lost, and when?" : "Add detail"} <span className="font-normal text-muted">{carry === "lost" ? "" : detailLabelNote(selected?.stage)}</span>
        </Label>
        <Textarea
          id={`${name}-note`}
          className="min-h-[76px] max-sm:resize-none"
          placeholder="Names, dates and numbers make an answer easier to verify."
          value={response?.narrative ?? ""}
          aria-describedby={noDetail ? `${name}-no-detail` : undefined}
          disabled={locked || mustConfirm}
          onChange={(e) => onChange(question.id, { narrative: e.target.value }, true)}
        />
      </div>

      <EvidenceSlot
        question={question}
        evidence={evidence}
        carried={carriedEvidence}
        carriedLabel={previous?.label ?? ""}
        locked={locked || mustConfirm}
        addable={!(locked || mustConfirm) || resubmit}
        enrollment={enrollment}
        checkpointId={checkpointId}
        onActive={onEvidenceActive}
        onAdded={onEvidenceAdded}
        onRemoved={onEvidenceRemoved}
      />
    </article>
  );
}

function EvidenceSlot({
  question,
  evidence,
  carried,
  carriedLabel,
  locked,
  addable,
  enrollment,
  checkpointId,
  onActive,
  onAdded,
  onRemoved,
}: {
  question: Question;
  evidence: EvidenceRow[];
  carried: EvidenceRow[];
  carriedLabel: string;
  locked: boolean;
  addable?: boolean;
  enrollment: Enrollment;
  checkpointId: string;
  onActive: (id: string, active: boolean) => void;
  onAdded: (item: EvidenceRow) => void;
  onRemoved: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(question.evidence_types[0]!);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const id = `ev-${question.id}`;
  const target = { checkpointId, questionId: question.id, dimension: question.dimension as DimensionCode, evidenceType: type };

  // Tell the form while an upload runs or a link is typed but not added, so leaving the page warns.
  const active = busy || (open && url.trim() !== "");
  useEffect(() => {
    onActive(id, active);
    return () => onActive(id, false);
  }, [id, active, onActive]);

  const run = async (work: () => Promise<EvidenceRow>) => {
    setBusy(true);
    setError(null);
    try {
      onAdded(await work());
      setUrl("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That could not be added. Try again.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const addLink = () => {
    let parsed: URL | null = null;
    try {
      parsed = new URL(url.trim());
    } catch {
      parsed = null;
    }
    if (!parsed || !/^https?:$/.test(parsed.protocol)) return setError("Enter a full link starting with https://");
    void run(() => addLinkEvidence(target, parsed.toString()));
  };

  const addFile = (file: File | undefined) => {
    if (!file) return;
    const problem = checkFile(file);
    if (problem) return setError(problem);
    void run(() => addFileEvidence(target, enrollment, file));
  };

  const openItem = async (item: EvidenceRow) => {
    const href = await evidenceHref(item);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  };

  const remove = async (item: EvidenceRow) => {
    setError(null);
    try {
      await removeEvidence(item);
      onRemoved(item.id);
    } catch {
      setError("That could not be removed. Try again.");
    }
  };

  const row = (item: EvidenceRow, isCarried: boolean) => (
    <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line py-2 last:border-b-0">
      <span className="grid size-7 shrink-0 place-items-center rounded-[6px] bg-subtle text-muted">
        {item.kind === "file" ? <FileText className="size-3.5" aria-hidden="true" /> : <Link2 className="size-3.5" aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <button type="button" onClick={() => void openItem(item)} className="inline-flex max-w-full cursor-pointer items-center gap-1 text-left text-[13.5px] font-medium underline-offset-2 hover:underline">
          <span className="truncate">{item.kind === "file" ? item.file_name : item.url}</span>
          <ExternalLink className="size-3 shrink-0 text-faint" aria-hidden="true" />
        </button>
        <span className="block text-[12px] text-muted">
          {EVIDENCE_LABEL.get(item.evidence_type) ?? item.evidence_type}
          {isCarried ? ` · from ${carriedLabel}` : ""}
          {item.review_note ? ` · “${item.review_note}”` : ""}
        </span>
      </span>
      <Badge tone={REVIEW_BADGE[item.review_status].tone}>{REVIEW_BADGE[item.review_status].label}</Badge>
      {!locked && !isCarried ? (
        <button type="button" onClick={() => void remove(item)} aria-label={`Remove ${item.file_name ?? item.url}`} className="grid size-7 cursor-pointer place-items-center rounded-[6px] text-muted hover:bg-subtle hover:text-danger">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium">Evidence</p>
        {(addable ?? !locked) && !open ? (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            <Paperclip className="size-3.5" aria-hidden="true" /> {locked ? "Add replacement evidence" : "Add evidence"}
          </Button>
        ) : null}
      </div>

      {evidence.length + carried.length > 0 ? (
        <ul className="mt-2">
          {carried.map((e) => row(e, true))}
          {evidence.map((e) => row(e, false))}
        </ul>
      ) : (
        <p className="mt-1.5 text-[12.5px] text-muted">
          Nothing attached. Proof that would count: {question.evidence_types.map((t) => EVIDENCE_LABEL.get(t) ?? t).join(", ")}.
        </p>
      )}

      {open ? (
        <div className="mt-3 grid gap-3 rounded-[8px] border border-line bg-subtle p-3.5">
          <div>
            <Label htmlFor={`${id}-type`}>What is it?</Label>
            <Select id={`${id}-type`} className="field-sm bg-white" value={type} onChange={(e) => setType(e.target.value)}>
              {question.evidence_types.map((t) => (
                <option key={t} value={t}>{EVIDENCE_LABEL.get(t) ?? t}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${id}-url`}>Paste a link</Label>
            <div className="flex flex-wrap gap-2">
              <Input id={`${id}-url`} type="url" inputMode="url" className="field-sm min-w-0 flex-1" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
              <Button size="sm" disabled={busy || !url.trim()} onClick={addLink}>Add link</Button>
            </div>
            <Hint className="mt-1.5">Make sure your program manager can open it.</Hint>
          </div>
          <div>
            <Label htmlFor={`${id}-file`}>Or upload a file</Label>
            <input
              id={`${id}-file`}
              ref={fileInput}
              type="file"
              accept={ACCEPTED_FILE_TYPES.join(",")}
              disabled={busy}
              onChange={(e) => addFile(e.target.files?.[0])}
              className="block w-full text-[13px] text-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-[6px] file:border file:border-solid file:border-line file:bg-white file:px-3 file:text-[13px] file:font-medium file:text-ink"
            />
            <Hint className="mt-1.5">PDF, image, Word, Excel, PowerPoint, CSV or text. Up to 10 MB.</Hint>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span role="status" className="text-[12.5px] text-muted">{busy ? "Adding…" : ""}</span>
            <Button size="sm" variant="ghost" className="max-sm:min-h-11" onClick={() => { setOpen(false); setError(null); }}>Close</Button>
          </div>
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-[12.5px] text-danger">{error}</p> : null}
    </div>
  );
}
