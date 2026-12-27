import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What a failed load says. The raw database or network text goes to the console, never the screen. */
export const LOAD_FAILED = "Something went wrong loading this. Check your connection and try again.";

/** A one-line result message under a form or action. */
export function Notice({ tone, children }: { tone: "ok" | "error" | "info" | "warn"; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-[8px] border px-3.5 py-2.5 text-[13px]",
        tone === "ok" && "border-ok/30 bg-ok/5 text-ok",
        tone === "error" && "border-danger/30 bg-danger/5 text-danger",
        tone === "info" && "border-line bg-subtle text-muted",
        tone === "warn" && "border-warn/40 bg-warn/5 text-warn",
      )}
    >
      {children}
    </p>
  );
}

/**
 * Loading text, a failed-load message, or the content. `error` only says that loading failed: its
 * text is not shown. With `onRetry`, the failure offers a "Try again" button.
 */
export function LoadState({ loading, error, onRetry, children }: { loading: boolean; error: string | null; onRetry?: () => void; children: React.ReactNode }) {
  if (loading) return <p className="text-[14px] text-muted" aria-busy="true">Loading…</p>;
  if (error) {
    return (
      <div className="grid justify-items-start gap-3">
        <Notice tone="error">{LOAD_FAILED}</Notice>
        {onRetry ? (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
    );
  }
  return <>{children}</>;
}
