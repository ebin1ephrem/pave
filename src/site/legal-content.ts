/**
 * The Privacy Policy and Terms of Use, word for word from docs/legal-source/privacy.md and
 * docs/legal-source/terms.md (the final text). Do not reword here: change the source first, then copy it.
 *
 * - **bold** marks the source's bold text.
 * - The address is SITE.contactEmail, written only in src/site/config.ts.
 * - getpave.si/<path> in the text is shown as written and links to that page (pages/legal.tsx).
 */
import { SITE } from "@/site/config";

/** The "Last updated" date of both documents. */
export const LEGAL_UPDATED = "24 December 2026";

const EMAIL = SITE.contactEmail ?? "";

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "table"; caption: string; head: string[]; rows: string[][] };

export interface LegalSection {
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  title: string;
  sections: LegalSection[];
}

export const PRIVACY: LegalDocument = {
  title: "Privacy Policy",
  sections: [
    {
      heading: "1. Who we are",
      blocks: [
        {
          type: "p",
          text: "PAVE, the Venture Progression Assessment tool, is run by **Merstra Consulting Pvt. Ltd.**, Elavathingal House, Parakkadavu, Aluva, Paravur, Kerala 683579, India, CIN U70200KL2023PTC082670 (“Merstra”, “we”). The framework is owned by Merstra Foundation. This policy covers the website getpave.si, the PAVE app and the forms on the website.",
        },
        { type: "p", text: `Questions about your data: write to the **PAVE privacy team** at ${EMAIL}.` },
      ],
    },
    {
      heading: "2. What PAVE is",
      blocks: [
        {
          type: "p",
          text: "PAVE helps incubators and accelerators measure how startups progress, at one or more checkpoints chosen by the program (Benchmark, Midline and Endline, or a single Evaluation). Programs invite founders. Founders answer questions and add evidence. Program managers review the answers. PAVE stores the results.",
        },
        { type: "p", text: "PAVE is for people aged 18 or older. Founders confirm this the first time they sign in." },
      ],
    },
    {
      heading: "3. What we collect, and why",
      blocks: [
        { type: "p", text: "**Visitors who send a form** (demo, sample report, footer question, contact):" },
        {
          type: "ul",
          items: [
            "name, work email, organisation, role, country, language, message, expected volume;",
            "an optional phone or WhatsApp number, only if you give one;",
            "the page or campaign that brought you (UTM parameters), if present.",
          ],
        },
        { type: "p", text: "We use this to reply to you and to run our sales and support. Basis: your request, and our legitimate interest in answering enquiries." },
        { type: "p", text: "**People with an account** (founders, program managers, customer admins, Merstra admins):" },
        {
          type: "ul",
          items: [
            "name, work email and role;",
            "your answers, evidence links and files, scores, comments, reviews and 90-day plans;",
            "your notice and consent history, including your confirmation that you are 18 or older, the notice version, and your email preferences;",
            "sign-in emails we send you, and reminder emails you can switch off.",
          ],
        },
        { type: "p", text: "We use this to provide PAVE to your program. Basis: providing the service your program has agreed with us." },
        { type: "p", text: "**Technical and security data:**" },
        {
          type: "ul",
          items: [
            "hashed network and email values used only to limit abuse of the forms;",
            "an audit log of who changed what (ids and actions, not the content), and a log when a Merstra admin opens a startup, with the reason given;",
            "a check from Cloudflare Turnstile that a form is sent by a person.",
          ],
        },
        { type: "p", text: "**Privacy requests** you send us, and how we handled them." },
      ],
    },
    {
      heading: "4. Research use of anonymised results",
      blocks: [
        {
          type: "p",
          text: "Your program has agreed that anonymised results are used for Merstra’s research. Before research use we remove names and details that identify a startup or a person, and we publish only combined figures for groups of at least 5 startups. We do not publish a startup’s results, or its name, without its written permission.",
        },
      ],
    },
    {
      heading: "5. Cookies and similar storage",
      blocks: [
        {
          type: "ul",
          items: [
            "**Essential:** keep you signed in and remember your cookie choice. They are always on.",
            "**Analytics (Google Analytics 4), public website only:** loads only if you press Accept on the cookie banner. Nothing loads if you press Reject. It is never used inside the app. Google sets cookies that last up to 2 years and your data is transferred to Google in the United States.",
          ],
        },
        { type: "p", text: "You can change your choice at any time from “Cookie settings” in the footer." },
      ],
    },
    {
      heading: "6. Who we share data with",
      blocks: [
        { type: "p", text: "We use these service providers (“processors”). They handle data only to provide their service to us." },
        {
          type: "table",
          caption: "Service providers",
          head: ["Provider", "What for", "Where"],
          rows: [
            ["Supabase", "Database, sign-in, files and server functions", "Region West EU (Ireland)"],
            ["Resend", "Sending invitations, reminders, sign-in links and enquiry emails", "Sending region Ireland; company in the US"],
            ["Hostinger", "Website hosting and our mailboxes", "Data centre region of the hosting plan for getpave.si"],
            ["Cloudflare", "Turnstile check on forms", "Global"],
            ["Brevo", "Newsletters and the contact list for demo and sample requests", "France"],
            ["Google (Analytics)", "Website statistics, only after you accept cookies", "United States"],
          ],
        },
        {
          type: "p",
          text: "Program managers see the answers of the startups in their program. Customer admins see their own organisation. Merstra admins can open any startup, and each time is logged with a reason. We do not sell personal data.",
        },
      ],
    },
    {
      heading: "7. Transfers outside your country",
      blocks: [
        { type: "p", text: "Some providers are in the United States or elsewhere. Where personal data is transferred, we rely on the providers’ contractual safeguards." },
      ],
    },
    {
      heading: "8. How long we keep data",
      blocks: [
        {
          type: "table",
          caption: "How long we keep data",
          head: ["Data", "Kept"],
          rows: [
            ["Demo, sample, footer and contact enquiries (including the phone number if given)", "12 months after the request"],
            ["Privacy requests", "24 months after we handle them"],
            ["Consent history", "While your account exists, then 3 years"],
            ["Audit log and admin access log", "Not deleted automatically"],
            ["Founder invitations not accepted", "Expire after 30 days, deleted after 90"],
            ["Assessment answers and evidence", "Until deletion is requested"],
            ["Accounts not used", "Not removed automatically"],
            ["Email preferences and unsubscribe records", "Kept after an account is deleted, so we respect your choice"],
          ],
        },
      ],
    },
    {
      heading: "9. Your rights",
      blocks: [
        {
          type: "ul",
          items: [
            "**Download your data:** signed in, open Account, Privacy, and choose “Download my data”. The file holds your own data. It leaves out managers’ review notes and score overrides.",
            "**Correct your data:** change your name in your profile, or write to us.",
            "**Delete your data, or ask any other question about it:** use the privacy request form at getpave.si/privacy-request. Merstra handles every request and replies **within 14 days**.",
            "**Change your cookie choice or reminder emails** at any time.",
            "You may complain to your data protection authority. In India that is the Data Protection Board of India. For people in the EU it is the Swedish authority, IMY (Integritetsskyddsmyndigheten).",
          ],
        },
      ],
    },
    {
      heading: "10. Security",
      blocks: [
        {
          type: "p",
          text: "Data is encrypted in transit. Access is limited by role and enforced in the database. Sign-in is by a single-use email link that expires after one hour. Admin access to a startup is logged. No system is perfectly secure, and we tell affected people and the authorities where the law requires.",
        },
      ],
    },
    {
      heading: "11. Changes",
      blocks: [{ type: "p", text: "If this policy changes in a way that matters, we update the date above and tell account holders in the app or by email." }],
    },
    {
      heading: "12. Contact",
      blocks: [{ type: "p", text: `PAVE privacy team, Merstra Consulting Pvt. Ltd., ${EMAIL}.` }],
    },
  ],
};

export const TERMS: LegalDocument = {
  title: "Terms of Use",
  sections: [
    {
      heading: "1. Who these terms are with",
      blocks: [
        {
          type: "p",
          text: "PAVE is run by **Merstra Consulting Pvt. Ltd.**, Elavathingal House, Parakkadavu, Aluva, Paravur, Kerala 683579, India, CIN U70200KL2023PTC082670 (“Merstra”, “we”). The Venture Progression Assessment Framework (VPAF) is the property of Merstra Foundation and is used by Merstra under a licence. By using getpave.si or the PAVE app you accept these terms. If you use PAVE for an organisation, you confirm you may accept them for it.",
        },
      ],
    },
    {
      heading: "2. The service",
      blocks: [
        {
          type: "p",
          text: "PAVE lets incubators, accelerators and similar programs measure how startups progress at one or more checkpoints chosen by the program (Benchmark, Midline and Endline, or a single Evaluation). Founders answer questions and add evidence. Program managers review them. PAVE shows stages, scores, profiles and reports.",
        },
      ],
    },
    {
      heading: "3. Who can use it",
      blocks: [
        {
          type: "ul",
          items: [
            "You must be **18 or older**.",
            "Accounts are by **invitation** from a program, a co-founder or Merstra. Use an email address you control. Do not share your sign-in links.",
            `Keep your sign-in email account secure. Tell us at ${EMAIL} if you think someone else used your account.`,
          ],
        },
      ],
    },
    {
      heading: "4. Your content",
      blocks: [
        {
          type: "ul",
          items: [
            "Answers, evidence, links and files you add stay yours (or your startup’s).",
            "You give Merstra the right to store, process and show them to the people entitled to see them (your program’s managers, your organisation’s admins and Merstra admins), to produce your results and reports, and to run the service.",
            "Your program has agreed that **anonymised results are used for Merstra’s research**. Before research use we remove names and details that identify a startup or a person, and we publish only combined figures for groups of at least 5 startups.",
            "Add only what you have the right to share. Do not upload other people’s personal data, or confidential material you are not allowed to share.",
            "Delete requests: use getpave.si/privacy-request. You can download your data at getpave.si/account/privacy. Reports already downloaded by your program cannot be recalled. If you leave a startup, its answers and evidence stay with the startup and its program.",
          ],
        },
      ],
    },
    {
      heading: "5. Acceptable use",
      blocks: [
        {
          type: "p",
          text: "Do not: misuse or probe PAVE for weaknesses, bypass its limits, upload harmful files, give false evidence, use another person’s account, copy the framework or its question sets to build a competing product, or use PAVE to break the law.",
        },
      ],
    },
    {
      heading: "6. Results",
      blocks: [
        {
          type: "p",
          text: "Stages, scores and reports are assessments based on the information given. They help programs make decisions. They are not a guarantee, a valuation, financial or legal advice. A manager’s review or override can change a score, and the system score stays alongside it.",
        },
      ],
    },
    {
      heading: "7. Intellectual property",
      blocks: [
        {
          type: "p",
          text: "The framework, question sets, stage definitions, software and website content belong to Merstra Foundation or Merstra, and are protected by copyright. You may use your own results and reports for your own internal and program purposes. You may share your own profile with investors and advisers. You may not republish the framework, its stage definitions or its questions.",
        },
      ],
    },
    {
      heading: "8. Availability and changes",
      blocks: [
        {
          type: "p",
          text: "We work to keep PAVE available but do not promise it will always be uninterrupted or error-free. We may update, pause or change features, and will give notice of changes that matter. We may suspend an account that breaks these terms or puts the service at risk.",
        },
      ],
    },
    {
      heading: "9. Liability",
      blocks: [
        {
          type: "p",
          text: "To the extent the law allows: PAVE is provided “as is”; Merstra is not liable for indirect or consequential loss; and Merstra’s total liability for any claim is limited to the fees paid for PAVE by your organisation in the 12 months before the claim, or INR 12,000, whichever is greater. Nothing here limits liability that cannot be limited by law.",
        },
      ],
    },
    {
      heading: "10. Programs and customers",
      blocks: [{ type: "p", text: "If your organisation has a separate agreement with Merstra, that agreement comes first where it differs from these terms." }],
    },
    {
      heading: "11. Privacy",
      blocks: [{ type: "p", text: "Our Privacy Policy explains how we handle personal data. It forms part of these terms." }],
    },
    {
      heading: "12. Law and disputes",
      blocks: [
        { type: "p", text: "These terms are governed by the laws of India. The courts of Kochi (Ernakulam), Kerala have jurisdiction, unless the law gives you another right." },
      ],
    },
    {
      heading: "13. Changes to these terms",
      blocks: [{ type: "p", text: "We may change these terms. We update the date above, and tell account holders of changes that matter." }],
    },
    {
      heading: "14. Contact",
      blocks: [{ type: "p", text: `PAVE team, Merstra Consulting Pvt. Ltd., ${EMAIL}.` }],
    },
  ],
};
