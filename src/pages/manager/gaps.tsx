import { Download, FileSearch } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { DIMENSIONS, type DimensionCode } from "../../../framework/schema";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { FilterChips } from "@/components/patterns/filter-chips";
import { NoProgram } from "@/components/patterns/no-program";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { type CheckpointType } from "@/founder/api";
import { downloadCsv } from "@/lib/csv";
import { useCheckpoints } from "@/lib/checkpoints";
import { useLoad } from "@/lib/use-load";
import type { Gap, GapIssue } from "@/manager/compute";
import { gapRequestNote } from "@/manager/gap-note";
import { loadResults, requestEvidence, type StartupResult } from "@/manager/results";
import { DIMENSION_NAME, ISSUE_LABEL, useCanManage } from "@/manager/shared";
import { describeEmails, EmailsNotSent, recordedDownload } from "@/ops/api";
import { VPAF } from "@/scoring/framework";

const EVIDENCE_LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));
const ISSUES: GapIssue[] = ["missing", "weak", "rejected", "unproven_below"];
type Row = Gap & { startup: StartupResult };

export default function EvidenceGaps() {
  const { label: cpLabel, options: cpOptions } = useCheckpoints();
  const { user, programId } = useSession();
  const canManage = useCanManage();
  const key = user?.preview || !programId ? null : programId;
  const { data, loading, error, reload } = useLoad(key, () => loadResults({ programId: programId! }, canManage));
  const program = user?.programs.find((p) => p.id === programId);

  const [checkpoints, setCheckpoints] = useState<CheckpointType[]>([]);
  const [dims, setDims] = useState<DimensionCode[]>([]);
  const [issues, setIssues] = useState<GapIssue[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const all: Row[] = (data?.startups ?? []).flatMap((s) => Object.values(s.checkpoints).flatMap((c) => (c?.gaps ?? []).map((g) => ({ ...g, startup: s }))));
  const rows = all.filter(
    (g) =>
      (!checkpoints.length || checkpoints.includes(g.checkpointType)) &&
      (!dims.length || dims.includes(g.dimension)) &&
      (!issues.length || issues.includes(g.issue)) &&
      (!search.trim() || g.startup.name.toLowerCase().includes(search.trim().toLowerCase())),
  );

  const [exportError, setExportError] = useState<string | null>(null);
  const exportCsv = () => {
    setExportError(null);
    void recordedDownload("gaps_csv", programId!, () => downloadCsv("pave-evidence-gaps.csv", [
      ["Startup", "Checkpoint", "Checkpoint status", "Dimension", "Question", "Answer", "Stage claimed", "Issue", "Proof that would count", "Unbroken stage"],
      ...rows.map((g) => [
        g.startup.name,
        cpLabel(g.checkpointType),
        g.checkpointStatus,
        DIMENSION_NAME[g.dimension],
        g.questionText,
        g.answer,
        g.claimedStage,
        ISSUE_LABEL[g.issue],
        g.evidenceTypes.map((t) => EVIDENCE_LABEL.get(t) ?? t).join("; "),
        g.unbrokenStage ?? "",
      ]),
    ])).catch((e: Error) => setExportError(e.message));
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow={program ? `${program.name}${program.tenant ? ` · ${program.tenant}` : ""}` : undefined}
        title="Evidence gaps"
        description="Stages 2 and 3 are answered in writing. From Stage 4 an attached proof is required. Listed: every answer at Stage 4 or above whose proof is missing, only weak, or rejected; every answer at Stage 2 or 3 whose proof was reviewed as weak; and every awarded stage with stages below it that are not covered. Unreviewed proof is not listed as a gap."
        actions={all.length ? <Button size="sm" variant="secondary" onClick={exportCsv}><Download className="size-3.5" aria-hidden="true" /> Export CSV</Button> : null}
      />
      <PageBody className="grid gap-5">
        {exportError ? <Notice tone="error">{exportError}</Notice> : null}
        {!key ? (
          <NoProgram icon={FileSearch} />
        ) : (
          <LoadState loading={loading} error={error} onRetry={reload}>
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="eyebrow w-[84px]">Checkpoint</span>
                <FilterChips label="Checkpoint" multiple options={cpOptions} selected={checkpoints} onChange={setCheckpoints} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="eyebrow w-[84px]">Dimension</span>
                <FilterChips label="Dimension" multiple options={DIMENSIONS.map((d) => ({ value: d.code, label: d.name }))} selected={dims} onChange={setDims} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="eyebrow w-[84px]">Issue</span>
                <FilterChips
                  label="Issue"
                  multiple
                  options={ISSUES.map((i) => ({ value: i, label: ISSUE_LABEL[i], count: all.filter((g) => g.issue === i).length }))}
                  selected={issues}
                  onChange={setIssues}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Label htmlFor="gap-search" className="eyebrow mb-0 w-[84px]">Startup</Label>
                <Input id="gap-search" className="field-sm max-w-[280px]" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>

            <p className="text-[13px] text-muted" role="status">{rows.length} of {all.length} gaps shown.</p>

            {all.length === 0 ? (
              <EmptyState icon={FileSearch} title="No gaps to show" body="Every claim at Stage 4 or above has proof attached, or nothing has been answered yet. Stages 2 and 3 are answered in writing." />
            ) : rows.length === 0 ? (
              <Notice tone="info">No gaps match these filters.</Notice>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-[13.5px]">
                  <caption className="sr-only">Evidence gaps</caption>
                  <thead>
                    <tr className="border-b border-line text-[11.5px] tracking-[0.07em] text-muted uppercase">
                      <th scope="col" className="px-4 py-3 font-semibold">Startup</th>
                      <th scope="col" className="px-3 py-3 font-semibold">Dimension</th>
                      <th scope="col" className="px-3 py-3 font-semibold">Claim</th>
                      <th scope="col" className="px-3 py-3 font-semibold">Issue</th>
                      <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((g) => {
                      const id = `${g.checkpointId}:${g.questionId}`;
                      return (
                        <GapRow key={id} gap={g} open={open === id} onToggle={() => setOpen(open === id ? null : id)} canManage={canManage} onChanged={reload} />
                      );
                    })}
                  </tbody>
                </table>
              </Card>
            )}
          </LoadState>
        )}
      </PageBody>
    </AppShell>
  );
}

function GapRow({ gap, open, onToggle, canManage, onChanged }: { gap: Row; open: boolean; onToggle: () => void; canManage: boolean; onChanged: () => void }) {
  const { label: cpLabel } = useCheckpoints();
  const locked = gap.checkpointStatus === "submitted" || gap.checkpointStatus === "reviewed";
  const proof = gap.evidenceTypes.map((t) => EVIDENCE_LABEL.get(t) ?? t);
  const [note, setNote] = useState(gapRequestNote(gap, DIMENSION_NAME[gap.dimension], proof));
  const [reopen, setReopen] = useState(locked);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const emails = await requestEvidence({ checkpointId: gap.checkpointId, dimensionName: DIMENSION_NAME[gap.dimension], note, reopen: locked && reopen });
      setResult({ tone: "ok", text: `${locked && reopen ? "Reopened and requested" : "Requested"}. ${describeEmails(emails)}` });
      onChanged();
    } catch (err) {
      if (err instanceof EmailsNotSent) {
        // Reopened all the same: refresh so the row shows the checkpoint as in progress again.
        setResult({ tone: "error", text: err.message });
        onChanged();
      } else {
        setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not work." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr className="border-b border-line align-top last:border-b-0">
        <th scope="row" className="px-4 py-3 font-medium">
          <Link to={`/manager/startups/${gap.startup.enrollmentId}?checkpoint=${gap.checkpointType}#${gap.dimension}`} className="underline-offset-2 hover:underline">{gap.startup.name}</Link>
          <span className="block text-[12px] font-normal text-muted">{cpLabel(gap.checkpointType)}{locked ? " · submitted" : " · in progress"}</span>
        </th>
        <td className="px-3 py-3">{DIMENSION_NAME[gap.dimension]}</td>
        <td className="px-3 py-3">
          {gap.issue === "unproven_below" ? (
            <>
              Stage {gap.claimedStage} awarded <span className="text-muted">· unbroken to Stage {gap.unbrokenStage}</span>
            </>
          ) : (
            <>
              {gap.answer} <span className="text-muted">· Stage {gap.claimedStage}</span>
            </>
          )}
          <span className="block text-[12px] text-muted">{gap.questionText}</span>
        </td>
        <td className="px-3 py-3"><Badge tone={gap.issue === "weak" || gap.issue === "unproven_below" ? "warn" : "danger"}>{ISSUE_LABEL[gap.issue]}</Badge></td>
        <td className="px-4 py-3 text-right">
          {canManage ? <Button size="sm" variant={open ? "ghost" : "secondary"} aria-expanded={open} onClick={onToggle}>{open ? "Close" : "Request evidence"}</Button> : null}
        </td>
      </tr>
      {open ? (
        <tr className="border-b border-line bg-subtle">
          <td colSpan={5} className="px-4 py-4">
            <form onSubmit={onSubmit} className="grid max-w-[720px] gap-3">
              <div>
                <Label htmlFor={`note-${gap.checkpointId}-${gap.questionId}`}>Note to the founders</Label>
                <Textarea id={`note-${gap.checkpointId}-${gap.questionId}`} className="min-h-[76px] bg-white" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              {locked ? (
                <label className="flex items-start gap-2 text-[13px]">
                  <input type="checkbox" className="mt-[3px] accent-[#151515]" checked={reopen} onChange={(e) => setReopen(e.target.checked)} />
                  <span>Reopen the {cpLabel(gap.checkpointType)} so they can add it. It is submitted, so otherwise they cannot.</span>
                </label>
              ) : null}
              <div><Button size="sm" type="submit" disabled={busy}>{busy ? "Sending…" : "Send request"}</Button></div>
              {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
            </form>
          </td>
        </tr>
      ) : null}
    </>
  );
}
