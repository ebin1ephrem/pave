import type { ReactNode } from "react";
import { LEGAL_TEXT_PENDING } from "@/content/consent";
import { Pending } from "@/site/components/primitives";

/**
 * Wraps consent wording from src/content/consent.ts. While LEGAL_TEXT_PENDING is true, development
 * builds outline it as pending (the lawyer's text is not in yet). Plain in production: the build
 * drops this branch, note included.
 */
export function LegalPending({ children }: { children: ReactNode }) {
  if (!import.meta.env.DEV || !LEGAL_TEXT_PENDING) return <>{children}</>;
  return (
    <Pending note="Consent wording: final text from the lawyer" block>
      {children}
    </Pending>
  );
}
