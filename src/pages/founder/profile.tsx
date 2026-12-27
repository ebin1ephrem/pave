import { Building2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { LoadState, Notice } from "@/components/patterns/notice";
import { SectionHeader } from "@/components/patterns/section-header";
import { WhoToContact } from "@/components/patterns/who-to-contact";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { type Enrollment } from "@/founder/api";
import { safeHref } from "@/lib/safe-href";
import {
  addCofounder,
  checkCofounder,
  checkpointCards,
  checkpointStatusLabel,
  displayWebsite,
  listFounders,
  loadMyStartups,
  nextStep,
  pickStartup,
  SHARED_MAILBOX_WARNING,
  type CofounderInput,
  type Founder,
  type FounderStartup,
} from "@/founder/profile";
import { describeEmails } from "@/ops/api";
import { MAX_FOUNDERS_PER_STARTUP } from "../../../supabase/functions/_shared/founders";
import { useEnrollment } from "@/founder/use-enrollment";
import { EmailSettings } from "./email-settings";

function NextStepCard({ enrollment }: { enrollment: Enrollment | null }) {
  const step = nextStep(enrollment);
  const box = "rounded-[12px] border p-5";
  if (step.kind === "go") {
    return (
      <div className={`${box} border-ink bg-canvas`}>
        <p className="eyebrow">Next step</p>
        <p className="mt-1.5 text-[15px]">The {step.name} assessment is open. It has six steps and saves as you go.</p>
        <Button asChild className="mt-4" variant="accent">
          <Link to={`/founder/assessment/${step.type}`}>{step.label}</Link>
        </Button>
      </div>
    );
  }
  const text =
    step.kind === "no_enrollment"
      ? "Your startup is not enrolled in a program yet, so there is no assessment to fill in."
      : step.kind === "not_open"
        ? `The ${step.name} assessment is not open yet. Your program manager opens it, and you will get an email when it is ready.`
        : "You have submitted every checkpoint. Your program manager has your answers.";
  return (
    <div className={`${box} border-line bg-subtle`}>
      <p className="eyebrow">Next step</p>
      <p className="mt-1.5 text-[15px]">{text}</p>
      {step.kind === "done" ? null : (
        <p className="mt-2 text-[13.5px] text-muted">
          Questions? <WhoToContact />
        </p>
      )}
    </div>
  );
}

/** The startup's details. The website is a link only when it is an http(s) address. */
export function Details({ startup, programName }: { startup: FounderStartup; programName: string | null }) {
  const website = safeHref(startup.website);
  const rows: [string, string | null][] = [
    ["Startup", startup.name],
    ["Sector", startup.sector],
    ["Website", displayWebsite(startup.website)],
    ["Founded", startup.founded_year ? String(startup.founded_year) : null],
    ["Program", programName],
  ];
  return (
    <div className="rounded-[12px] border border-line bg-canvas p-5">
      <dl className="grid gap-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="eyebrow">{label}</dt>
            <dd className="mt-1 text-[14.5px]">
              {label === "Website" && value && website ? (
                <a href={website} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  {value}
                </a>
              ) : (
                value ?? <span className="text-faint">Not given</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[12.5px] text-muted">To change these details, ask your program manager.</p>
    </div>
  );
}

function Checkpoints({ enrollment }: { enrollment: Enrollment | null }) {
  if (!enrollment) return <p className="text-[14px] text-muted">Checkpoints appear here once your startup is enrolled in a program.</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-3">
      {checkpointCards(enrollment).map(({ checkpoint: c, name, position }) => {
        const open = enrollment.windows[c.type]?.is_open === true;
        const label = checkpointStatusLabel(c, open);
        return (
          <li key={c.id} className="rounded-[12px] border border-line bg-canvas p-4">
            {position ? <p className="text-[12px] text-muted">{position}</p> : null}
            <p className="mt-0.5 text-[16px] font-medium tracking-[-0.02em]">{name}</p>
            <Badge className="mt-2" tone={c.status === "reviewed" ? "ok" : c.status === "submitted" ? "dark" : open ? "accent" : "faint"}>
              {label}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

function AddCofounder({ startupId, founders, onAdded }: { startupId: string; founders: Founder[]; onAdded: () => void }) {
  const [form, setForm] = useState<CofounderInput>({ name: "", email: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof CofounderInput, string>>>({});
  const [sharedFor, setSharedFor] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  if (founders.length >= MAX_FOUNDERS_PER_STARTUP) {
    return <Notice tone="info">This startup has {MAX_FOUNDERS_PER_STARTUP} founders, the most allowed.</Notice>;
  }

  const set = (k: keyof CofounderInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    if (k === "email") {
      setSharedFor(null);
      setConfirmed(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setResult(null);
    const checked = checkCofounder(form, founders.map((f) => f.email));
    if (!checked.ok) {
      setErrors(checked.errors);
      (checked.errors.name ? nameRef : emailRef).current?.focus();
      return;
    }
    // A shared mailbox needs a deliberate second step: tick the box, then send.
    if (checked.shared && !(sharedFor === checked.email && confirmed)) {
      setSharedFor(checked.email);
      return;
    }
    setBusy(true);
    try {
      const emails = await addCofounder(startupId, form, checked.shared);
      setResult({ tone: "ok", text: `${form.name.trim()} was added. ${describeEmails(emails)}` });
      setForm({ name: "", email: "" });
      setSharedFor(null);
      setConfirmed(false);
      onAdded();
    } catch (err) {
      setResult({ tone: "error", text: err instanceof Error ? err.message : "That did not work. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const shared = sharedFor !== null && sharedFor === form.email.trim().toLowerCase();
  return (
    <form onSubmit={onSubmit} noValidate className="rounded-[12px] border border-line bg-canvas p-5">
      <p className="flex items-center gap-2 text-[15px] font-medium">
        <UserPlus className="size-4" aria-hidden="true" /> Add a co-founder
      </p>
      <p className="mt-1 text-[13px] text-muted">
        Each founder gets their own sign-in. Use the person's own work address, not a shared one.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="cofounder-name">Name</Label>
          <Input
            ref={nameRef}
            id="cofounder-name"
            autoComplete="off"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "cofounder-name-error" : undefined}
          />
          {errors.name ? <p id="cofounder-name-error" className="mt-1.5 text-[12.5px] text-danger">{errors.name}</p> : null}
        </div>
        <div>
          <Label htmlFor="cofounder-email">Email</Label>
          <Input
            ref={emailRef}
            id="cofounder-email"
            type="email"
            autoComplete="off"
            value={form.email}
            onChange={(e) => set("email", e.target.value)}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "cofounder-email-error" : undefined}
          />
          {errors.email ? <p id="cofounder-email-error" className="mt-1.5 text-[12.5px] text-danger">{errors.email}</p> : null}
        </div>
      </div>
      {shared ? (
        <div role="alert" className="mt-4 rounded-[8px] border border-warn/40 bg-warn/5 p-3.5 text-[13px]">
          <p className="text-warn">{SHARED_MAILBOX_WARNING}</p>
          <label className="mt-2.5 flex cursor-pointer items-start gap-2.5">
            <input type="checkbox" className="mt-[3px] size-4 shrink-0 accent-[#151515]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>Only {form.name.trim() || "this person"} reads this mailbox. Send the invitation to it anyway.</span>
          </label>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={busy || (shared && !confirmed)}>
          {busy ? "Sending…" : shared ? "Send to the shared address" : "Add and send invitation"}
        </Button>
      </div>
      {result ? (
        <div className="mt-3">
          <Notice tone={result.tone}>{result.text}</Notice>
        </div>
      ) : null}
    </form>
  );
}

/** The startup's founders and "Add a co-founder". `initialFailed` is for tests: render the failed load. */
export function Founders({ startupId, initialFailed = false }: { startupId: string; initialFailed?: boolean }) {
  const [founders, setFounders] = useState<Founder[] | null>(null);
  const [failed, setFailed] = useState(initialFailed);
  const load = useCallback(() => {
    setFailed(false);
    listFounders(startupId)
      .then((f) => {
        setFounders(f);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [startupId]);
  useEffect(load, [load]);

  if (failed) {
    return (
      <LoadState loading={false} error="The founders could not be loaded." onRetry={load}>
        {null}
      </LoadState>
    );
  }
  if (!founders) return <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>;
  return (
    <div className="grid gap-4">
      <ul className="divide-y divide-line rounded-[12px] border border-line bg-canvas">
        {founders.map((f) => (
          <li key={f.email} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
            <span>
              <span className="block text-[14.5px] font-medium">{f.full_name || "Name not given"}</span>
              <span className="block text-[13px] text-muted">{f.email}</span>
            </span>
            <Badge tone={f.status === "joined" ? "ok" : "neutral"}>{f.status === "joined" ? "Joined" : "Invited"}</Badge>
          </li>
        ))}
      </ul>
      <AddCofounder startupId={startupId} founders={founders} onAdded={load} />
    </div>
  );
}

/** The founder's landing page after sign-in and consent. */
export default function FounderProfile() {
  const { user, programId } = useSession();
  const { status: enrollmentStatus, enrollment, reload: reloadEnrollment } = useEnrollment();
  const [startups, setStartups] = useState<FounderStartup[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Bumped by "Try again" after a failed load, to load the startups again. */
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setStartups(null);
    setAttempt((n) => n + 1);
    reloadEnrollment();
  };

  useEffect(() => {
    if (user?.preview) return setStartups([]);
    let cancelled = false;
    loadMyStartups()
      .then((s) => !cancelled && setStartups(s))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [user?.preview, attempt]);

  const startup = startups ? pickStartup(startups, enrollment?.program_id ?? programId) : null;
  // Only show the enrollment when it belongs to this startup's programs.
  const shownEnrollment = startup && enrollment && startup.programIds.includes(enrollment.program_id) ? enrollment : null;
  const programName = shownEnrollment ? (user?.programs.find((p) => p.id === shownEnrollment.program_id)?.name ?? null) : null;
  const step = nextStep(shownEnrollment);

  return (
    <AppShell>
      <PageHeader
        eyebrow={programName ?? undefined}
        title={startup?.name ?? "Your startup"}
        pageTitle="Your startup"
        description="Your startup's details, its founders and where you are in the program."
        actions={
          step.kind === "go" ? (
            <Button asChild size="sm" variant="accent">
              <Link to={`/founder/assessment/${step.type}`}>{step.label}</Link>
            </Button>
          ) : null
        }
      />
      <PageBody>
        {failed || enrollmentStatus === "error" ? (
          <LoadState loading={false} error="Your startup could not be loaded." onRetry={retry}>
            {null}
          </LoadState>
        ) : startups === null || enrollmentStatus === "loading" ? (
          <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>
        ) : !startup ? (
          <div className="rounded-[12px] border border-dashed border-line-strong p-8 text-center">
            <Building2 className="mx-auto size-6 text-faint" aria-hidden="true" />
            <p className="mt-3 text-[16px] font-medium">No startup is linked to your account</p>
            <p className="mx-auto mt-2 max-w-[52ch] text-[14px] leading-relaxed text-muted">
              You are signed in, but you have not been added to a startup yet. <WhoToContact />
            </p>
          </div>
        ) : (
          <div className="grid gap-10">
            <NextStepCard enrollment={shownEnrollment} />
            <section>
              <SectionHeader eyebrow="Profile" title="Startup details" />
              <div className="mt-4">
                <Details startup={startup} programName={programName} />
              </div>
            </section>
            <section>
              <SectionHeader eyebrow="Progress" title="Checkpoints" />
              <div className="mt-4">
                <Checkpoints enrollment={shownEnrollment} />
              </div>
            </section>
            <section>
              <SectionHeader eyebrow="Team" title="Founders" />
              <div className="mt-4">
                <Founders startupId={startup.id} />
              </div>
            </section>
            <section>
              <SectionHeader eyebrow="You" title="Email settings" />
              <div className="mt-4">
                <EmailSettings preview={user?.preview} />
              </div>
            </section>
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}
