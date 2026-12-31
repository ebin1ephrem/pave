/**
 * Every new word in the home page's footer, and nowhere else. All of them are placeholders: pending Ebin.
 * They show only while SHOW_FOOTER_PROFILE (src/site/config.ts) is true, and are left out of the published
 * JavaScript while it is false.
 */
export type FooterRoleId = "founder" | "program" | "funder";
/** The footer's two buttons: "Ask a question" and "Book a demo". */
export type FooterAction = "ask" | "book";

export interface FooterRole {
  id: FooterRoleId;
  label: string;
  /** The button that stands out once this role is chosen; the other is outlined. */
  primary: FooterAction;
}

export const FOOTER_ROLES: readonly FooterRole[] = [
  { id: "founder", label: "Founder", primary: "ask" }, // pending Ebin
  { id: "program", label: "Program team", primary: "book" }, // pending Ebin
  { id: "funder", label: "Funder", primary: "book" }, // pending Ebin
];

/** The chooser's name for screen readers; not shown. */
export const FOOTER_CHOOSER_LABEL = "Who are you?"; // pending Ebin
