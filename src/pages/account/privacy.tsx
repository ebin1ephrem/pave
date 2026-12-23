import { useCallback, useEffect, useId, useReducer, useState } from "react";
import { Link } from "react-router-dom";
import {
  choiceMeta,
  choiceReducer,
  loadPrivacy,
  noticeMeta,
  NOT_A_FOUNDER,
  downloadMyData,
  EXPORT_ERROR,
  saveChoice,
  showsChoices,
  shownValue,
  SAVE_ERROR,
  type ChoiceState,
  type PrivacyRecord,
  type Purpose,
} from "@/account/privacy";
import { useSession, type Role } from "@/auth/session";
import { LegalPending } from "@/components/patterns/legal-pending";
import { LoadState, Notice } from "@/components/patterns/notice";
import { SectionHeader } from "@/components/patterns/section-header";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { CONSENT, SHOW_MARKETING_CHOICE } from "@/content/consent";
import { cn } from "@/lib/utils";
import { privacyContact } from "@/site/config";

/** /account/privacy: for everyone signed in. Reads and saves through the database functions only. */
export default function AccountPrivacy() {
  const { user } = useSession();
  const [record, setRecord] = useState<PrivacyRecord | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setRecord(null);
    loadPrivacy()
      .then((r) => !cancelled && setRecord(r))
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <AppShell>
      <PageHeader title="Privacy" description="Your data notice, how your data is used, and copies of your data." />
      <PageBody>
        <PrivacyView role={user?.role ?? null} record={record} loadError={loadError} onReload={() => setAttempt((n) => n + 1)} />
      </PageBody>
    </AppShell>
  );
}

/**
 * The page body: loading, a load failure with Try again, or the notice, research use (decided by the
 * program, so no switch), the marketing choice while SHOW_MARKETING_CHOICE is on, and "Your data".
 */
export function PrivacyView({
  role,
  record,
  loadError,
  onReload,
  save = saveChoice,
  showMarketing = SHOW_MARKETING_CHOICE,
}: {
  /** The signed-in person's role: the switch is for founders and anyone with a record. */
  role: Role | null;
  record: PrivacyRecord | null;
  loadError: string | null;
  onReload: () => void;
  save?: (purpose: Purpose, granted: boolean) => Promise<PrivacyRecord["marketing"]>;
  /** For tests: the marketing switch-back-on path. */
  showMarketing?: boolean;
}) {
  return (
    <div className="grid max-w-[720px] gap-10">
      <LoadState loading={!record && !loadError} error={loadError} onRetry={onReload}>
        {record ? (
          <>
            <section aria-labelledby="privacy-notice">
              <SectionHeader eyebrow="Required" title="Data notice" />
              <LegalPending>
                <div className="mt-4 rounded-[12px] border border-line p-4">
                  <h2 id="privacy-notice" className="text-[14.5px] font-medium">
                    {CONSENT.purposes.essential.label}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{CONSENT.purposes.essential.body}</p>
                  <p className="mt-3 text-[12.5px] text-muted">{noticeMeta(record.notice)}</p>
                </div>
                <div className="mt-3 rounded-[12px] border border-line p-4">
                  <h2 id="privacy-program-research" className="text-[14.5px] font-medium">
                    {CONSENT.programResearch.label}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{CONSENT.programResearch.body}</p>
                </div>
              </LegalPending>
            </section>

            {showMarketing ? (
              <section aria-label={CONSENT.optionalHeading}>
                <SectionHeader eyebrow={CONSENT.optionalHeading} title="Your choices" />
                {showsChoices(role, record) ? (
                  <div className="mt-4 grid gap-3">
                    <ChoiceSwitch purpose="marketing" initial={record.marketing} save={save} />
                  </div>
                ) : (
                  <p className="mt-4 text-[14px] leading-relaxed">
                    {NOT_A_FOUNDER} <ContactLine />
                  </p>
                )}
              </section>
            ) : null}
          </>
        ) : null}
      </LoadState>

      <section aria-label="Your data">
        <SectionHeader eyebrow="Your data" title="Copies and deletion" />
        <DownloadMyData />
        <p className="mt-4 text-[14px]">
          <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
            Privacy Policy
          </Link>
        </p>
      </section>
    </div>
  );
}

export type DownloadStatus = { status: "idle" } | { status: "loading" } | { status: "failed" } | { status: "done"; fileName: string };

/**
 * "Download my data": fetches the caller's own data (my_data_export) and saves it as
 * pave-my-data-YYYY-MM-DD.json. Deletion is asked for by email or through the privacy request form.
 */
export function DownloadMyData({
  download = () => downloadMyData(),
  initial = { status: "idle" },
}: {
  download?: () => Promise<string>;
  /** For tests: the state to render first. */
  initial?: DownloadStatus;
}) {
  const [state, setState] = useState<DownloadStatus>(initial);
  const run = async () => {
    if (state.status === "loading") return;
    setState({ status: "loading" });
    try {
      setState({ status: "done", fileName: await download() });
    } catch {
      setState({ status: "failed" });
    }
  };
  const loading = state.status === "loading";
  return (
    <div className="mt-4 grid gap-3" data-download="my-data">
      <p className="text-[14px] leading-relaxed">
        To download a copy of your data, press Download my data. To have your data deleted, <ContactLine />
      </p>
      <div>
        <Button type="button" variant="secondary" onClick={run} disabled={loading} aria-busy={loading || undefined}>
          {loading ? "Preparing your file…" : "Download my data"}
        </Button>
      </div>
      {state.status === "failed" ? (
        <div className="grid gap-2">
          <Notice tone="error">{EXPORT_ERROR}</Notice>
          <div>
            <Button type="button" variant="secondary" onClick={run}>
              Try again
            </Button>
          </div>
        </div>
      ) : null}
      {state.status === "done" ? <Notice tone="ok">Saved as {state.fileName}.</Notice> : null}
    </div>
  );
}

/**
 * "write to <privacy contact> or use the privacy request form." or, with no shareable address, "use
 * the privacy request form.". Used for deletion requests and by the line non-founders see instead of
 * the switches.
 */
function ContactLine() {
  const contact = privacyContact();
  const form = (
    <Link to="/privacy-request" className="underline underline-offset-2 hover:text-ink">
      privacy request form
    </Link>
  );
  return contact ? (
    <>
      write to{" "}
      <a href={`mailto:${contact}`} className="underline underline-offset-2 hover:text-ink">
        {contact}
      </a>{" "}
      or use the {form}.
    </>
  ) : (
    <>use the {form}.</>
  );
}

/**
 * One optional choice: its wording from src/content/consent.ts, a switch, and the save result.
 * The switch shows the stored value, or the value being saved while it saves; a failed save goes
 * back to the stored value and offers Retry.
 */
export function ChoiceSwitch({
  purpose,
  initial,
  save,
  initialSave,
}: {
  purpose: Purpose;
  initial: PrivacyRecord["research"];
  save: (purpose: Purpose, granted: boolean) => Promise<PrivacyRecord["research"]>;
  /** For tests: render a known save state. */
  initialSave?: ChoiceState["save"];
}) {
  const [state, dispatch] = useReducer(choiceReducer, { stored: initial, save: initialSave ?? { status: "idle" } });
  const id = useId();
  const text = CONSENT.purposes[purpose];
  const on = shownValue(state);
  const saving = state.save.status === "saving";

  const run = useCallback(
    async (want: boolean) => {
      dispatch({ type: "start", want });
      try {
        dispatch({ type: "saved", choice: await save(purpose, want) });
      } catch {
        dispatch({ type: "failed" });
      }
    },
    [purpose, save],
  );

  return (
    <div className="grid gap-2">
      <div className="flex items-start justify-between gap-4 rounded-[12px] border border-line p-4">
        <LegalPending>
          <div className="min-w-0">
            <p id={`${id}-label`} className="text-[14px] font-medium">
              {text.label}
            </p>
            <p id={`${id}-hint`} className="mt-1 text-[13px] leading-relaxed text-muted">
              {text.body}
            </p>
            <p className="mt-2 text-[12.5px] text-muted">{choiceMeta(state.stored)}</p>
          </div>
        </LegalPending>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          aria-busy={saving || undefined}
          aria-disabled={saving || undefined}
          data-purpose={purpose}
          onClick={() => {
            if (!saving) void run(!state.stored.granted);
          }}
          className="-my-1.5 -mr-1.5 grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-full"
        >
          <span
            aria-hidden="true"
            className={cn("inline-flex h-6 w-10 items-center rounded-full border p-0.5", on ? "justify-end border-ink bg-ink" : "justify-start border-control bg-subtle")}
          >
            <span className={cn("block size-[18px] rounded-full bg-canvas", !on && "border border-control")} />
          </span>
          <span className="sr-only">{on ? "On" : "Off"}</span>
        </button>
      </div>
      {state.save.status === "saving" ? <Notice tone="info">Saving…</Notice> : null}
      {state.save.status === "saved" ? <Notice tone="ok">Saved.</Notice> : null}
      {state.save.status === "failed" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="error">{SAVE_ERROR}</Notice>
          <Button size="sm" variant="secondary" onClick={() => state.save.status === "failed" && void run(state.save.want)}>
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}
