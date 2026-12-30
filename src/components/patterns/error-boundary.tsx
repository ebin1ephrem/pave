import { Component, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ROLE_HOME, useSession } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { ERROR_PAGE } from "@/content/app-copy";
import { contactFor } from "@/site/config";
import { useNoIndex } from "@/site/components/primitives";
import { MessagePage } from "./message-page";

/**
 * Shown in place of a screen that failed. It says nothing about the error, and sends nothing anywhere.
 * Plain links, not router links: it may stand outside the router, and a full page load starts clean.
 */
export function ErrorPage({ home = "/" }: { home?: string }) {
  useNoIndex("Something went wrong");
  const email = contactFor("general");
  return (
    <MessagePage
      logo={(brand) => (
        <a href="/" aria-label="PAVE, home" className="inline-flex">
          {brand}
        </a>
      )}
      title={ERROR_PAGE.title}
      body={
        email ? (
          <>
            {ERROR_PAGE.body} <a className="underline underline-offset-2 hover:text-ink" href={`mailto:${email}`}>{email}</a>.
          </>
        ) : (
          ERROR_PAGE.bodyNoContact
        )
      }
    >
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => window.location.reload()}>{ERROR_PAGE.retry}</Button>
        <Button asChild variant="secondary">
          <a href={home}>{ERROR_PAGE.back}</a>
        </Button>
      </div>
    </MessagePage>
  );
}

interface Props {
  children: ReactNode;
  /** Where "Back to PAVE" goes. */
  home?: string;
  /** When this changes, the screen is tried again: the address, so Back and Forward leave the error page. */
  resetKey?: string;
}

/** Catches an error thrown while rendering anything inside it, and shows the error page instead. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? <ErrorPage home={this.props.home} /> : this.props.children;
  }
}

/** "Back to PAVE": the role's home page, or the public home page when signed out or when that page is the one that failed. */
export const homeAfterError = (roleHome: string | null, pathname: string): string => (roleHome && roleHome !== pathname ? roleHome : "/");

/** Around one routed area of the app (src/App.tsx): a layout route with nothing of its own to show. */
export function AreaBoundary() {
  const { user } = useSession();
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname} home={homeAfterError(user?.role ? ROLE_HOME[user.role] : null, pathname)}>
      <Outlet />
    </ErrorBoundary>
  );
}
