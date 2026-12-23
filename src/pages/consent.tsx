import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { NOTHING_NEEDED, type ConsentNeeds } from "@/auth/consent";
import { ROLE_HOME, useSession } from "@/auth/session";
import { Brand } from "@/components/shell/brand";
import { Button } from "@/components/ui/button";
import { LegalPending } from "@/components/patterns/legal-pending";
import { CONSENT, SHOW_MARKETING_CHOICE } from "@/content/consent";
import { usePageTitle } from "@/lib/page-title";

/** Shown to a founder before anything else, until they have answered every part it asks. */
export default function Consent() {
  const { user, acceptConsent, signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  usePageTitle(CONSENT.title);

  const onAccept = async (choices: { marketing: boolean }) => {
    setBusy(true);
    const failed = await acceptConsent(choices);
    setError(failed);
    setBusy(false);
    // Whatever address the founder arrived at, they land on their startup's profile.
    if (!failed) navigate(ROLE_HOME.founder, { replace: true });
  };

  return (
    <ConsentView
      needs={user?.consentNeeds ?? NOTHING_NEEDED}
      busy={busy}
      error={error}
      onAccept={(choices) => void onAccept(choices)}
      onSignOut={() => void signOut()}
    />
  );
}

/**
 * Whether the continue button (CONSENT.accept) can be pressed: never while saving, and, when the notice is
 * being asked, only once the age confirmation is ticked.
 */
export function canContinue(needs: ConsentNeeds, ageConfirmed: boolean, busy: boolean): boolean {
  return !busy && (!needs.notice || ageConfirmed);
}

/**
 * The screen itself. The notice (essential use) is always shown and has no checkbox: continuing
 * is how it is accepted. When the notice is asked, the age confirmation is a required checkbox:
 * accepting the notice records it, through the notice version (src/content/consent.ts). Research
 * use is decided by the program, so it is a plain notice with no control. Marketing is an unticked
 * choice, shown only while SHOW_MARKETING_CHOICE is on and it still needs an answer; declining keeps
 * full access. Analytics is never shown while the product does not use it
 * (CONSENT.purposes.analytics.shown).
 */
export function ConsentView({
  needs,
  busy,
  error,
  onAccept,
  onSignOut,
  showMarketing = SHOW_MARKETING_CHOICE,
}: {
  needs: ConsentNeeds;
  busy: boolean;
  error: string | null;
  onAccept: (choices: { marketing: boolean }) => void;
  onSignOut: () => void;
  /** For tests: the marketing switch-back-on path. */
  showMarketing?: boolean;
}) {
  const [marketing, setMarketing] = useState(false);
  const [adult, setAdult] = useState(false);
  const { essential } = CONSENT.purposes;
  const askMarketing = showMarketing && needs.marketing;

  return (
    <main className="min-h-dvh bg-subtle px-5 py-10">
      <div className="mx-auto max-w-[620px]">
        <Brand className="mb-8" />
        <div className="rounded-[12px] border border-line bg-canvas p-6 sm:p-8">
          <LegalPending>
            <h1 className="display-md">{CONSENT.title}</h1>
            <p className="mt-3 text-[15px] text-muted">{CONSENT.intro}</p>
            <dl className="mt-6 grid gap-5">
              {CONSENT.sections.map((s) => (
                <div key={s.heading}>
                  <dt className="eyebrow">{s.heading}</dt>
                  <dd className="mt-1.5 text-[14.5px] leading-relaxed">{s.body}</dd>
                </div>
              ))}
            </dl>
            <section aria-labelledby="consent-essential" className="mt-6 rounded-[8px] bg-subtle p-4">
              <h2 id="consent-essential" className="text-[14.5px] font-medium">
                {essential.label} <span className="font-normal text-muted">· Required</span>
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{essential.body}</p>
            </section>
            <section aria-labelledby="consent-program-research" className="mt-3 rounded-[8px] bg-subtle p-4">
              <h2 id="consent-program-research" className="text-[14.5px] font-medium">{CONSENT.programResearch.label}</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{CONSENT.programResearch.body}</p>
            </section>
            {needs.notice ? (
              <label htmlFor="consent-age" className="mt-4 flex cursor-pointer items-start gap-3 rounded-[8px] border border-line p-4">
                <input
                  id="consent-age"
                  type="checkbox"
                  required
                  aria-required="true"
                  className="mt-[3px] size-4 shrink-0 accent-[#151515]"
                  checked={adult}
                  onChange={(e) => setAdult(e.target.checked)}
                />
                <span className="min-w-0 text-[14.5px] font-medium">
                  {CONSENT.ageConfirmation} <span className="font-normal text-muted">· Required</span>
                </span>
              </label>
            ) : null}
            {askMarketing ? (
              <fieldset className="mt-6 grid gap-3">
                <legend className="eyebrow mb-3">{CONSENT.optionalHeading}</legend>
                <Choice id="consent-marketing" checked={marketing} onChange={setMarketing} label={CONSENT.purposes.marketing.label} body={CONSENT.purposes.marketing.body} />
                {/* Analytics: CONSENT.purposes.analytics.shown is false. Add its choice here, with its own
                    version and column, only once the product uses analytics. */}
              </fieldset>
            ) : null}
          </LegalPending>
          {error ? <p role="alert" className="mt-4 text-[13px] text-danger">{error}</p> : null}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="cursor-pointer text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline" onClick={onSignOut}>
              {CONSENT.decline}
            </button>
            <Button onClick={() => onAccept({ marketing: askMarketing && marketing })} disabled={!canContinue(needs, adult, busy)}>
              {busy ? "Saving…" : CONSENT.accept}
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}

function Choice({ id, checked, onChange, label, body }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; body: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-line p-4">
      <input id={id} type="checkbox" className="mt-[3px] size-4 shrink-0 accent-[#151515]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[14.5px] font-medium">{label}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-muted">{body}</span>
      </span>
    </label>
  );
}
