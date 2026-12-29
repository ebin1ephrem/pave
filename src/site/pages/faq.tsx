import { Plus } from "lucide-react";
import { type FaqItem, visibleFaq } from "@/site/content";
import { PageHero } from "@/site/components/page-hero";
import { Pending, Section, usePageMeta } from "@/site/components/primitives";

/** `arrive`: the questions rise in one after another (src/site/reveal.ts). */
export function FaqList({ items, arrive = false }: { items: FaqItem[]; arrive?: boolean }) {
  return (
    <div className="divide-y divide-line border-y border-line" data-reveal={arrive ? "list" : undefined}>
      {items.map((item) => {
        const answer = <p className="max-w-[64ch] pb-6 text-[15px] leading-relaxed text-muted">{item.a}</p>;
        return (
          <details key={item.q} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[16.5px] font-medium tracking-[-0.015em] [&::-webkit-details-marker]:hidden">
              {item.q}
              <Plus
                className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45"
                aria-hidden="true"
              />
            </summary>
            {item.pending ? (
              <Pending note={item.pending} block>
                {answer}
              </Pending>
            ) : (
              answer
            )}
          </details>
        );
      })}
    </div>
  );
}

export default function Faq() {
  usePageMeta("/faq");
  return (
    <>
      <PageHero title="Questions programs ask." />
      <Section>
        <div className="max-w-[860px]">
          <FaqList items={visibleFaq()} />
        </div>
      </Section>
    </>
  );
}
