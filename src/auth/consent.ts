import { MARKETING_VERSION, NOTICE_VERSION, RESEARCH_VERSION } from "@/content/consent";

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

/** What the consent screen still has to ask. `any` false: the person goes straight in. */
export interface ConsentNeeds {
  notice: boolean;
  research: boolean;
  marketing: boolean;
  any: boolean;
}

export const NOTHING_NEEDED: ConsentNeeds = { notice: false, research: false, marketing: false, any: false };

/**
 * Which parts need an answer. Each part is asked when it was never answered, or was answered for
 * an older version of its text. A "no" to research or marketing is an answer like any other: it
 * never blocks access, and it is not asked again until that text changes.
 */
export function needsConsent(stored: StoredConsent | null, current: ConsentVersions = CURRENT_VERSIONS): ConsentNeeds {
  const notice = stored?.noticeVersion !== current.notice;
  const research = stored?.researchVersion !== current.research;
  const marketing = stored?.marketingVersion !== current.marketing;
  return { notice, research, marketing, any: notice || research || marketing };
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
 * research and marketing only when the screen asked about them, so a choice that was not on the
 * screen is kept as it is.
 */
export function recordConsentArgs(
  needs: ConsentNeeds,
  choices: { research: boolean; marketing: boolean },
  current: ConsentVersions = CURRENT_VERSIONS,
): Record<string, string | boolean> {
  return {
    _notice_version: current.notice,
    ...(needs.research ? { _research: choices.research, _research_version: current.research } : {}),
    ...(needs.marketing ? { _marketing: choices.marketing, _marketing_version: current.marketing } : {}),
  };
}
