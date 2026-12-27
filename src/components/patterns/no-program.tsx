import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { Button } from "@/components/ui/button";
import { WhoToContact } from "@/components/patterns/who-to-contact";

/** What "No program selected" says, by role: the person who can fix it differs for each. */
export function noProgramText(role: string | null | undefined): string {
  if (role === "merstra_admin") return "There are no programs yet. Create one for an organisation.";
  if (role === "customer_admin") return "Merstra has not set up a program for your organisation yet.";
  return "Ask your organisation's PAVE administrator to assign you.";
}

/** The empty state of a program screen when the person has no program to look at. */
export function NoProgram({ icon }: { icon: LucideIcon }) {
  const { user } = useSession();
  const role = user?.role;
  return (
    <EmptyState
      icon={icon}
      title="No program selected"
      body={
        role === "customer_admin" ? (
          <>
            {noProgramText(role)} <WhoToContact ask="Ask your Merstra contact" />
          </>
        ) : (
          noProgramText(role)
        )
      }
      action={
        role === "merstra_admin" ? (
          <Button asChild size="sm">
            <Link to="/admin/programs">Create a program</Link>
          </Button>
        ) : undefined
      }
    />
  );
}

/** Under an empty submission list: founders can only submit while their checkpoint is open. */
export function CheckpointOpenHint() {
  return (
    <p className="text-[13.5px] text-muted">
      Founders can submit only while the checkpoint is open.{" "}
      <Link to="/manager/checkpoints" className="text-ink underline underline-offset-2">
        Checkpoints
      </Link>
    </p>
  );
}
