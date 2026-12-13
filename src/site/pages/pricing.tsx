import { ArrowRight, Check, Globe2, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { SITE } from "@/site/config";
import { PageHero, Pending, Section, usePageMeta } from "@/site/components/primitives";
import { priceLabel, shownBands } from "@/site/pricing";

export default function Pricing() {
  usePageMeta(
    "PAVE pricing",
    "PAVE is priced per evaluation: one startup in one program, measured at Benchmark and Endline, with the reports.",
  );
  const price = priceLabel(SITE.pricing.perEvaluation);
  const bands = shownBands(SITE.pricing.volumeBands);

  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Priced per evaluation."
        lede="One evaluation is one startup in one program: its Benchmark and Endline measurement, with the reports. Founders do not pay."
      />

      <Section>
        <div className="grid gap-4 lg:grid-cols-2">
          {/* The unit */}
          <div className="on-dark flex flex-col rounded-[16px] border border-ink bg-ink p-7 text-on-dark">
            <div className="flex items-center justify-between">
              <h2 className="text-[22px] tracking-[-0.03em]">One evaluation</h2>
              <span className="block h-[3px] w-9 rounded-full bg-accent" />
            </div>
            <p className="mt-1.5 text-[14px] text-on-dark-muted">One startup in one program</p>
            <p className="mt-8 font-display text-[32px] leading-none font-medium tracking-[-0.035em]">
              {SITE.pricing.perEvaluation ? price : <Pending note="Price per evaluation">{price}</Pending>}
            </p>
            <div className="mt-auto pt-8">
              <Button asChild className="w-full" variant="accent">
                <Link to="/demo">
                  Contact us <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>

          {/* What is included */}
          <Pending note="What one evaluation includes" block>
            <div className="h-full rounded-[16px] border border-line p-7">
              <h2 className="text-[22px] tracking-[-0.03em]">What one evaluation includes</h2>
              <ul className="mt-6 grid gap-2.5 text-[14.5px] text-muted">
                {SITE.pricing.included.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </Pending>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {/* Volume */}
          <Pending note="Volume bands and their prices" block>
            <div className="h-full rounded-[16px] border border-line p-7">
              <h2 className="text-[18px] tracking-[-0.02em]">Volume</h2>
              {bands.length ? (
                <table className="mt-4 w-full border-collapse text-left text-[14px]">
                  <caption className="sr-only">Price per evaluation by yearly volume</caption>
                  <tbody>
                    {bands.map((b) => (
                      <tr key={b.range} className="border-b border-line last:border-0">
                        <th scope="row" className="py-3 font-normal text-muted">{b.range}</th>
                        <td className="py-3 text-right font-medium">{b.price}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-3 text-[14.5px] leading-relaxed text-muted">
                  Running many evaluations a year? Volume pricing is on request.
                </p>
              )}
            </div>
          </Pending>

          {/* Pilot */}
          <Pending note="Pilot terms" block>
            <div className="h-full rounded-[16px] border border-line p-7">
              <h2 className="text-[18px] tracking-[-0.02em]">Pilot</h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{SITE.pricing.pilotNote}</p>
            </div>
          </Pending>
        </div>
      </Section>

      {SITE.showEmergingMarkets || SITE.showAssessmentService ? (
        <Section tone="subtle">
          <div className="grid gap-4 lg:grid-cols-2">
            {SITE.showEmergingMarkets ? (
              <Pending note="Whether the Emerging Markets Edition launches with v1, eligibility, and limits" block>
                <div className="flex h-full flex-col rounded-[16px] border border-line bg-canvas p-7">
                  <span className="grid size-10 place-items-center rounded-[8px] bg-accent">
                    <Globe2 className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <p className="eyebrow mt-6">Emerging Markets Edition</p>
                  <h2 className="mt-2 text-[24px] leading-[1.15] tracking-[-0.03em]">Free for eligible programs in emerging markets.</h2>
                  <p className="mt-3 text-[15px] leading-relaxed text-muted">
                    Verified incubators and accelerators in eligible countries can run PAVE at no cost, within set limits. In
                    return, programs agree to contribute anonymised progression data to Merstra's research.
                  </p>
                  <div className="mt-auto pt-7">
                    <Button asChild variant="secondary">
                      <Link to="/demo?interest=emerging-markets">
                        Check eligibility <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </Pending>
            ) : null}
            {SITE.showAssessmentService ? (
              <Pending note="Assessment-as-a-service offer and price" block>
                <div className="flex h-full flex-col rounded-[16px] border border-line bg-canvas p-7">
                  <span className="grid size-10 place-items-center rounded-[8px] bg-subtle">
                    <UsersRound className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <p className="eyebrow mt-6">Assessment as a service</p>
                  <h2 className="mt-2 text-[24px] leading-[1.15] tracking-[-0.03em]">Prefer that Merstra runs the assessment for you?</h2>
                  <p className="mt-3 text-[15px] leading-relaxed text-muted">
                    Our team can conduct Benchmark, Midline and Endline assessments for your cohort and deliver the profiles.
                  </p>
                  <div className="mt-auto pt-7">
                    <Button asChild variant="secondary">
                      <Link to="/demo?interest=assessment-service">
                        Talk to us <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </Pending>
            ) : null}
          </div>
        </Section>
      ) : null}
    </>
  );
}
