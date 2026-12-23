import { MARKETING_VERSION, NOTICE_VERSION, RESEARCH_VERSION, SHOW_MARKETING_CHOICE } from "@/content/consent";

/** A person's current consent, as my_consent() returns it. Null versions mean "never decided". */
export interface StoredConsent {
  noticeVersion: string | null;
  research: boolean;
  researchVersion: string | null;
  marketing: boolean;
  marketingVersion: string | null;
}

export interface ConsentVersions {
  notice: string;
  research: string;
  marketing: string;
}

export const CURRENT_VERSIONS: ConsentVersions = { notice: NOTICE_VERSION, research: RESEARCH_VERSION, marketing: MARKETING_VERSION };

/**
 * What the consent screen still has to ask. `any` false: the person goes straight in. Research is
 * never asked: the program decides it (src/content/consent.ts).
 */
export interface ConsentNeeds {
  notice: boolean;
  marketing: boolean;
  any: boolean;
}

export const NOTHING_NEEDED: ConsentNeeds = { notice: false, marketing: false, any: false };

/**
 * Which parts need an answer. The notice is asked when it was never accepted, or was accepted for
 * an older version. Marketing, only while SHOW_MARKETING_CHOICE is on, likewise; a "no" is an
 * answer like any other, never blocks access and is not asked again until its text changes.
 */
export function needsConsent(
  stored: StoredConsent | null,
  current: ConsentVersions = CURRENT_VERSIONS,
  showMarketing: boolean = SHOW_MARKETING_CHOICE,
): ConsentNeeds {
  const notice = stored?.noticeVersion !== current.notice;
  const marketing = showMarketing && stored?.marketingVersion !== current.marketing;
  return { notice, marketing, any: notice || marketing };
}

/** The row my_consent() returns, or none. */
export interface MyConsentRow {
  notice_version: string | null;
  research: boolean | null;
  research_version: string | null;
  marketing: boolean | null;
  marketing_version: string | null;
}

export function fromMyConsent(row: MyConsentRow | null | undefined): StoredConsent | null {
  if (!row) return null;
  return {
    noticeVersion: row.notice_version,
    research: row.research === true,
    researchVersion: row.research_version,
    marketing: row.marketing === true,
    marketingVersion: row.marketing_version,
  };
}

/**
 * The arguments for record_consent. The notice is always recorded (the person has just read it);
 * marketing only when the screen asked about it. Research is never sent, so any research answer
 * given earlier is kept as it is.
 */
export function recordConsentArgs(
  needs: ConsentNeeds,
  choices: { marketing: boolean },
  current: ConsentVersions = CURRENT_VERSIONS,
): Record<string, string | boolean> {
  return {
    _notice_version: current.notice,
    ...(needs.marketing ? { _marketing: choices.marketing, _marketing_version: current.marketing } : {}),
  };
}
