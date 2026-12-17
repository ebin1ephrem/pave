import { bandOf, type Band } from "@/components/patterns/stage-badge";
import { Button } from "@/components/ui/button";
import type { CheckpointType } from "@/founder/api";
import { averageStage } from "./compute";
import type { StartupResult } from "./results";

/** The Cohort page's filters: band (by average stage at the checkpoint) and sector. */
export function filterCohort(startups: StartupResult[], type: CheckpointType, bands: Band[], sectors: string[]): StartupResult[] {
  return startups.filter((s) => {
    const dims = s.checkpoints[type]?.dims;
    if (bands.length && (!dims || !bands.includes(bandOf(Math.round(averageStage(dims)))))) return false;
    if (sectors.length && !sectors.includes(s.sector?.trim().toLowerCase() ?? "")) return false;
    return true;
  });
}

/** What the page shows: the program has no startups, the filters match none, or the grid. */
export function cohortView(total: number, matching: number): "no-startups" | "no-matches" | "grid" {
  if (total === 0) return "no-startups";
  return matching === 0 ? "no-matches" : "grid";
}

/**
 * A live region that is always on the page, so screen readers announce the message when the
 * filters stop matching. Empty while there are matches.
 */
export function NoMatchesStatus({ show, onClear }: { show: boolean; onClear: () => void }) {
  return (
    <div role="status" aria-live="polite">
      {show ? (
        <div className="rounded-[12px] border border-dashed border-line-strong bg-canvas px-6 py-10 text-center">
          <p className="text-[15px] font-medium">No startups match these filters.</p>
          <div className="mt-4 flex justify-center">
            <Button size="sm" variant="secondary" onClick={onClear}>
              Clear filters
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
