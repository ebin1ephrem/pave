import { ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { checkReason, hasRecentAccess, NOTE_MAX, REASONS, rememberAccess, type ReasonCode } from "@/admin/access";
import { openStartupAsAdmin, startupOfEnrollment } from "@/admin/audit-api";
import { useSession } from "@/auth/session";
import { LoadState, Notice } from "@/components/patterns/notice";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";

/**
 * In front of one startup's data (/manager/startups/:enrollmentId and its assessment view).
 * A Merstra admin gives a reason first; it is recorded in the admin access log and remembered for
 * that startup for 30 minutes in this browser session. Everyone else passes straight through.
 * Nothing below this renders, so nothing is loaded, until the reason is recorded.
 */
export function AdminAccessGate({
  children,
  initialState,
}: {
  children: ReactNode;
  /** For tests: the state to render first (a Merstra admin only). */
  initialState?: "error";
}) {
  const { user } = useSession();
  const { enrollmentId } = useParams();
  const isAdmin = user?.role === "merstra_admin" && !user.preview;
  const [startup, setStartup] = useState<{ id: string; name: string } | null>(null);
  const [state, setState] = useState<"loading" | "ask" | "open" | "missing" | "error">(isAdmin ? (initialState ?? "loading") : "open");
  /** Bumped by "Try again" after a failed load, to load again. */
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState<ReasonCode | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAdmin || !enrollmentId) return setState("open");
    let cancelled = false;
    setState("loading");
    startupOfEnrollment(enrollmentId)
      .then((s) => {
        if (cancelled) return;
        if (!s) return setState("missing");
        setStartup(s);
        setState(hasRecentAccess(s.id, Date.now(), sessionStorage) ? "open" : "ask");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [isAdmin, enrollmentId, attempt]);

  if (state === "open") return <>{children}</>;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkReason(reason, note);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await openStartupAsAdmin(startup!.id, reason!, note);
      rememberAccess(startup!.id, Date.now(), sessionStorage);
      setState("open");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The reason could not be recorded. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader eyebrow="Merstra admin" title={startup ? `Open ${startup.name}` : "Open a startup"} pageTitle="Open a startup" />
      <PageBody>
        {state === "loading" ? (
          <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>
        ) : state === "missing" ? (
          <div className="grid justify-items-start gap-3">
            <Notice tone="info">This startup no longer exists.</Notice>
            <Button asChild size="sm" variant="secondary"><Link to="/manager">Back to cohort</Link></Button>
          </div>
        ) : state === "error" ? (
          <div className="grid justify-items-start gap-3">
            <LoadState loading={false} error="The startup could not be loaded." onRetry={() => setAttempt((n) => n + 1)}>
              {null}
            </LoadState>
            <Button asChild size="sm" variant="ghost"><Link to="/manager">Back to cohort</Link></Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="max-w-[560px] rounded-[12px] border border-line bg-canvas p-6">
            <p className="flex items-center gap-2 text-[15px] font-medium">
              <ShieldCheck className="size-4" aria-hidden="true" /> Why are you opening this startup's data?
            </p>
            <p className="mt-1.5 text-[13px] text-muted">
              Your reason is recorded in the admin access log with your name and the time. It covers this startup for 30
              minutes in this browser session.
            </p>
            <fieldset className="mt-4 grid gap-2">
              <legend className="sr-only">Reason</legend>
              {REASONS.map((r) => (
                <label key={r.code} className="flex cursor-pointer items-center gap-2.5 text-[14px]">
                  <input
                    type="radio"
                    name="access-reason"
                    className="size-4 accent-[#151515]"
                    checked={reason === r.code}
                    onChange={() => {
                      setReason(r.code);
                      setError(null);
                    }}
                  />
                  {r.label}
                </label>
              ))}
            </fieldset>
            <div className="mt-4">
              <Label htmlFor="access-note">Note {reason === "other" ? "(required)" : "(optional)"}</Label>
              <Textarea id="access-note" rows={2} maxLength={NOTE_MAX + 20} value={note} onChange={(e) => setNote(e.target.value)} />
              <p className="mt-1 text-[12px] text-muted">{note.trim().length} of {NOTE_MAX} characters</p>
            </div>
            {error ? (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Recording…" : "Record reason and open"}
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link to="/manager">Back</Link>
              </Button>
            </div>
          </form>
        )}
      </PageBody>
    </AppShell>
  );
}
