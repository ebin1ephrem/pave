import { Building2, GraduationCap, Landmark, Lightbulb, Rocket } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AudienceShapes } from "@/site/components/audience-shapes";
import { PageHero } from "@/site/components/page-hero";
import { Section, usePageMeta } from "@/site/components/primitives";
import { ScrollRefresh } from "@/site/motion/scroll-refresh";

const SEGMENTS = [
  {
    id: "incubators",
    icon: Building2,
    title: "Incubators",
    problem: "Long programs, changing staff, and no shared record of where each incubatee stands.",
    pave: "A Benchmark at entry, a profile at each review, and a clear record of what moved while the venture was with you.",
  },
  {
    id: "accelerators",
    icon: Rocket,
    title: "Accelerators",
    problem: "A short window and pressure to show movement by demo day.",
    pave: "A Benchmark in week one, a plan weighted to the weakest dimension, and an Endline that shows change in numbers.",
  },
  {
    id: "universities",
    icon: GraduationCap,
    title: "Universities and research institutions",
    problem: "Spin-outs with strong technology and little else, assessed differently by every office.",
    pave: "One consistent assessment that puts customer, model, ownership, team and funding next to the technology.",
  },
  {
    id: "government",
    icon: Landmark,
    title: "Government and donor-funded programs",
    problem: "Many implementing partners, each reporting in its own format.",
    pave: "The same six dimensions and nine stages across every partner, measured by the same rules.",
  },
];

export default function WhoItsFor() {
  usePageMeta("/who-its-for");

  return (
    <>
      <PageHero title="One measure for every kind of startup program." />

      <Section>
        <ScrollRefresh />
        <AudienceShapes
          audiences={SEGMENTS.map(({ id, icon: Icon, title, problem, pave }) => ({
            id,
            text: (
              <>
                <span className="grid size-10 place-items-center rounded-[8px] bg-subtle">
                  <Icon className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />
                </span>
                <h2 className="mt-5 text-[28px] leading-[1.12] tracking-[-0.03em] lg:text-[34px]">{title}</h2>
                <p className="eyebrow mt-6 text-[12px] text-ink-soft">The problem</p>
                <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">{problem}</p>
                <p className="eyebrow mt-5 text-[12px] text-ink">With PAVE</p>
                <p className="mt-2 text-[16px] leading-relaxed">{pave}</p>
              </>
            ),
          }))}
        />
      </Section>

      <Section id="founders" tone="subtle">
        <div className="grid items-center gap-8 md:grid-cols-[auto_1fr_auto] md:gap-10">
          <span className="grid size-14 place-items-center rounded-[12px] bg-accent">
            <Lightbulb className="size-6" strokeWidth={1.7} aria-hidden="true" />
          </span>
          <div>
            <h2 className="display-md">Founders</h2>
            <p className="lede mt-4 max-w-[64ch]">
              You get a clear picture of where your venture stands, what proof is missing, and what to do in the next 90 days.
              Your program invites you; there is nothing to buy.
            </p>
          </div>
          <Button asChild variant="secondary">
            <Link to="/sign-in">Sign in</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
