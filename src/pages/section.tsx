import { Inbox, Lock } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import { ROLE_HOME, useSession } from "@/auth/session";
import { EmptyState } from "@/components/patterns/empty-state";
import { AppShell, PageBody, PageHeader } from "@/components/shell/app-shell";
import { Brand } from "@/components/shell/brand";
import { findNavItem } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { noAccessMessage } from "@/founder/profile";
import { usePageTitle } from "@/lib/page-title";
import { contactFor } from "@/site/config";

/** Signed-in screen for a nav item that has no content yet: page header plus its empty state. */
export default function SectionPage() {
  const { loading, user, signOut } = useSession();
  const { pathname } = useLocation();
  // The loading and no-access screens have no PageHeader; the section page itself is titled by it.
  usePageTitle(loading ? "Loading" : user && !user.role ? "No access" : null);

  if (loading) {
    return (
      <main className="grid min-h-dvh place-items-center text-[14px] text-muted" aria-busy="true">
        Loading…
      </main>
    );
  }
  if (!user) return <Navigate to="/sign-in" replace />;

  if (!user.role) {
    return (
      <main className="grid min-h-dvh place-items-center bg-subtle px-5">
        <div className="w-full max-w-[460px]">
          <Brand className="mb-6" />
          <EmptyState
            icon={Lock}
            title="You no longer have access to a startup"
            body={noAccessMessage(user.email, contactFor("general"))}
            action={
              <Button size="sm" variant="secondary" onClick={() => void signOut()}>
                Sign out
              </Button>
            }
          />
        </div>
      </main>
    );
  }

  const item = findNavItem(user.role, pathname);
  if (!item) return <Navigate to={ROLE_HOME[user.role]} replace />;

  return (
    <AppShell>
      <PageHeader title={item.label} />
      <PageBody>
        <EmptyState icon={item.icon ?? Inbox} title={item.empty.title} body={item.empty.body} />
      </PageBody>
    </AppShell>
  );
}
