import type { ReactElement, ReactNode } from "react";
import { Brand } from "@/components/shell/brand";

/** A whole page with one short message: the logo, a heading, a line and what to do next. */
export function MessagePage({ logo, title, body, children }: { logo: (brand: ReactElement) => ReactNode; title: string; body: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="max-w-[420px] text-center">
        {logo(<Brand />)}
        <h1 className="display-md mt-8">{title}</h1>
        <p className="mt-3 text-[14px] text-muted">{body}</p>
        {children}
      </div>
    </main>
  );
}
