import { cn } from "@/lib/utils";

/**
 * A progress bar with its count written out, so the meaning never rests on the bar alone.
 * `decorative` drops the progressbar role and hides the bar from assistive technology, for places
 * where the same numbers are already in text nearby (inside a button, for example).
 * The fill eases between values; with reduced motion it jumps.
 */
export function ProgressMeter({
  value,
  max,
  label,
  text,
  decorative = false,
  slim = false,
  className,
}: {
  value: number;
  max: number;
  /** The accessible name, e.g. "Assessment progress". */
  label: string;
  /** The visible count, e.g. "23 of 50 answered". Omit to show no text. */
  text?: string;
  decorative?: boolean;
  slim?: boolean;
  className?: string;
}) {
  const safeMax = Math.max(0, max);
  const now = Math.min(Math.max(0, value), safeMax);
  const percent = safeMax === 0 ? 0 : (now / safeMax) * 100;
  const bar = (
    <span className={cn("block w-full overflow-hidden rounded-full bg-line", slim ? "h-1" : "h-1.5")}>
      <span
        className="block h-full rounded-full bg-ink transition-[width] duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      />
    </span>
  );
  return (
    <span className={cn("flex min-w-0 flex-col gap-1", className)}>
      {decorative ? (
        <span aria-hidden="true">{bar}</span>
      ) : (
        <span
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={safeMax}
          aria-valuenow={now}
          aria-valuetext={text}
        >
          {bar}
        </span>
      )}
      {text ? <span className="text-[12.5px] text-muted tabular-nums">{text}</span> : null}
    </span>
  );
}
