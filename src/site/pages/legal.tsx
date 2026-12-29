import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SITE } from "@/site/config";
import { PageHero } from "@/site/components/page-hero";
import { Section, usePageMeta } from "@/site/components/primitives";
import { LEGAL_UPDATED, PRIVACY, TERMS, type LegalBlock, type LegalDocument } from "@/site/legal-content";

const LINK = "underline underline-offset-2 hover:text-ink";

/** Escapes a string for use inside a RegExp. */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One line of legal text: **bold** as <strong>, the contact address as a mailto link, and
 * getpave.si/<path> as a link to that page. The words are shown exactly as written.
 */
export function LegalText({ text }: { text: string }): ReactNode {
  const email = SITE.contactEmail;
  const pattern = new RegExp(`(\\*\\*[^*]+\\*\\*|getpave\\.si/[a-z/-]+${email ? `|${escape(email)}` : ""})`, "g");
  return text.split(pattern).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (email && part === email) return <a key={i} href={`mailto:${email}`} className={LINK}>{part}</a>;
    if (/^getpave\.si\/[a-z/-]+$/.test(part)) return <Link key={i} to={part.slice("getpave.si".length)} className={LINK}>{part}</Link>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.type) {
    case "p":
      return <p className="mt-3"><LegalText text={block.text} /></p>;
    case "ul":
      return (
        <ul className="mt-3 grid list-disc gap-2 pl-5">
          {block.items.map((item) => <li key={item}><LegalText text={item} /></li>)}
        </ul>
      );
    case "table":
      return (
        <div className="mt-4 overflow-x-auto rounded-[12px] border border-line">
          <table className="w-full min-w-[520px] text-left text-[14.5px] leading-snug">
            <caption className="sr-only">{block.caption}</caption>
            <thead>
              <tr className="border-b border-line bg-subtle">
                {block.head.map((h) => <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row[0]} className="border-b border-line align-top last:border-b-0">
                  {row.map((cell, i) =>
                    i === 0 ? (
                      <th key={i} scope="row" className="px-4 py-3 font-medium">{cell}</th>
                    ) : (
                      <td key={i} className="px-4 py-3 text-muted-strong">{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/** A whole document: the "Last updated" line, then each numbered section. */
export function LegalBody({ doc, idPrefix }: { doc: LegalDocument; idPrefix: string }) {
  return (
    <div className="grid max-w-[72ch] grid-cols-[minmax(0,1fr)] gap-10 text-[16px] leading-relaxed">
      <p>
        <strong className="font-semibold">Last updated:</strong> {LEGAL_UPDATED}
      </p>
      {doc.sections.map((s, i) => (
        <section key={s.heading} aria-labelledby={`${idPrefix}-${i + 1}`}>
          <h2 id={`${idPrefix}-${i + 1}`} className="text-[22px] font-medium tracking-[-0.02em]">
            {s.heading}
          </h2>
          {s.blocks.map((b, j) => <Block key={j} block={b} />)}
        </section>
      ))}
    </div>
  );
}

/** The Privacy Policy and the Terms of Use, from src/site/legal-content.ts. */
export default function Legal({ kind }: { kind: "privacy" | "terms" }) {
  const doc = kind === "privacy" ? PRIVACY : TERMS;
  usePageMeta(kind === "privacy" ? "/privacy" : "/terms");

  return (
    <>
      <PageHero band="legal" eyebrow="Legal" title={doc.title} />
      <Section>
        <LegalBody doc={doc} idPrefix={kind} />
      </Section>
    </>
  );
}
