import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { PAGE_SIZES, rangeLabel, type Page, type PageSize } from "@/reports/listing";

/** "n–m of N", items per page, and back and forward buttons. Wraps onto two lines on a phone. */
export function Pager({
  label,
  page,
  size,
  onPage,
  onSize,
  back = "Previous",
  forward = "Next",
  extra,
  where = "top",
}: {
  /** What is being paged, for screen readers: "Startups", "Stored reports". */
  label: string;
  page: Page<unknown>;
  size: PageSize;
  onPage: (page: number) => void;
  onSize: (size: PageSize) => void;
  back?: string;
  forward?: string;
  /** Extra text after the range, e.g. how many reports the page holds. */
  extra?: string;
  /** A second pager under a long list: named apart, and not announced twice. */
  where?: "top" | "bottom";
}) {
  const sizeId = useId();
  return (
    <nav aria-label={`${label} pages${where === "bottom" ? ", bottom of list" : ""}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
      <p className="tabular-nums text-muted" aria-live={where === "top" ? "polite" : undefined}>
        <span className="font-medium text-ink">{rangeLabel(page)}</span>
        {extra ? <span> · {extra}</span> : null}
      </p>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <label htmlFor={sizeId} className="text-muted">Per page</label>
        <select id={sizeId} className="field field-sm w-auto" value={size} onChange={(e) => onSize(Number(e.target.value) as PageSize)}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <Button size="sm" variant="secondary" disabled={page.page <= 1} onClick={() => onPage(page.page - 1)}>
          <ChevronLeft className="size-3.5" aria-hidden="true" /> {back}
        </Button>
        <Button size="sm" variant="secondary" disabled={page.page >= page.pages} onClick={() => onPage(page.page + 1)}>
          {forward} <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

/** A labelled search box that filters as you type. */
export function SearchField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="w-full sm:max-w-[320px]">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          id={id}
          type="search"
          className="field field-sm pl-8"
          value={value}
          placeholder={placeholder ?? label}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
