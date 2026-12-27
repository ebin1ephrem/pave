import { DIMENSIONS, type DimensionCode } from "../../framework/schema";

/**
 * Copy shared by more than one public page. Source: site copy v0.1.
 * Full stage detail (stage statements, typical evidence, scoring rules) is in stage-detail-content.ts.
 */

export const DIMENSION_QUESTIONS: Record<DimensionCode, string> = {
  CUS: "Has anyone agreed to buy, and can you win customers repeatedly?",
  PRD: "Does it work, where, and how reliably?",
  BIZ: "Who pays, at what price, and does the model hold as you grow?",
  MOT: "What do you own that others cannot easily copy?",
  TEA: "Can the organisation deliver without depending on one person?",
  CAP: "Do you know what money you need and can you raise it?",
};

export interface DimensionDetail {
  code: DimensionCode;
  name: string;
  summary: string;
}

export const DIMENSION_DETAILS: DimensionDetail[] = [
  {
    code: "CUS",
    name: "Customer",
    summary: "From believing there is a customer to winning and keeping customers repeatedly.",
  },
  {
    code: "PRD",
    name: "Product",
    summary: "From an idea to something that runs reliably at commercial volume.",
  },
  {
    code: "BIZ",
    name: "Business Model",
    summary: "From not knowing who pays to a model that keeps working as the venture grows.",
  },
  {
    code: "MOT",
    name: "Moat",
    summary:
      "What the venture owns that others cannot easily copy: patents, designs, brand, trade secrets, data, licences, exclusive agreements.",
  },
  {
    code: "TEA",
    name: "Team",
    summary: "From one person to an organisation that does not depend on its founders for every task.",
  },
  {
    code: "CAP",
    name: "Capital",
    summary: "From no view of the money to a choice between sources of capital.",
  },
];

// Keep the page copy in step with the framework's fixed vocabulary.
if (DIMENSION_DETAILS.map((d) => d.name).join() !== DIMENSIONS.map((d) => d.name).join()) {
  throw new Error("Site dimension copy is out of step with framework/schema.ts");
}

export const BANDS = [
  { name: "Explore", range: "Stages 1–3", text: "The venture is forming its beliefs and making first contact with reality." },
  { name: "Validate", range: "Stages 4–6", text: "Those beliefs are being tested with customers, users and funders." },
  { name: "Scale", range: "Stages 7–9", text: "What works is being repeated and grown." },
] as const;

export interface FaqItem {
  q: string;
  a: string;
  /** Unresolved [CONFIRM]/[TBD] note. Items with `hidden` are left off the public page until resolved. */
  pending?: string;
  hidden?: boolean;
}

export const FAQ: FaqItem[] = [
  {
    q: "What is PAVE?",
    a: "A tool for assessing how far a startup has progressed across six dimensions, with evidence, at the start, middle and end of a support program.",
  },
  { q: "Who fills in the assessment?", a: "Founders. A program manager can also complete it with them during a call." },
  {
    q: "How long does it take a founder?",
    a: "We will publish a typical time after testing with the first cohort.",
    pending: "Founder completion time, after testing with the first cohort",
    hidden: true,
  },
  {
    q: "What counts as evidence?",
    a: "Documents that show the claim is true: interview notes, signed letters of intent, invoices, test reports, filing receipts, budgets, pitch decks. Each question says what fits.",
  },
  {
    q: "What if a founder has no evidence?",
    a: "Early stages are answered in writing, so a written answer can still count there. Later stages need attached proof: without it the claim is not counted, and the gap appears on the manager's list. Nothing is hidden and nobody is disqualified.",
  },
  { q: "Can a manager change a score?", a: "Yes, with a written reason. The original score and the override are both kept." },
  {
    q: "Can a score go down?",
    a: "Only with proof that something was lost, the venture pivoted, or an earlier score was too high.",
  },
  {
    q: "Is PAVE an investment rating?",
    a: "No. It describes progress. It does not value a company or recommend an investment.",
  },
  { q: "Do founders pay?", a: "No." },
  {
    q: "Who can see a startup's data?",
    a: "The founders, the managers of the program they are enrolled in, and that organisation's admins. Merstra admins can open any startup, and each time is logged with a reason. Anonymised results are used for Merstra's research, published only as combined figures for groups of at least 5 startups.",
  },
  {
    q: "Where is data stored?",
    a: "We will publish the hosting region and provider here once decided.",
    pending: "Hosting region and provider",
    hidden: true,
  },
  {
    q: "Can we use our own framework instead?",
    a: "Not in the first version.",
    pending: "Confirm: not in v1",
  },
  {
    q: "Can Merstra run the assessments for us?",
    a: "Yes, as a service. Our team can conduct the Benchmark, Midline and Endline assessments and deliver the profiles.",
    pending: "Confirm assessment-as-a-service offer",
    hidden: true,
  },
];

/** In production, unresolved answers are left out; in development they show, outlined. */
export const visibleFaq = () => FAQ.filter((f) => !f.hidden || import.meta.env.DEV);
