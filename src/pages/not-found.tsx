import { Link } from "react-router-dom";
import { ROLE_HOME, useSession } from "@/auth/session";
import { Brand } from "@/components/shell/brand";
import { Button } from "@/components/ui/button";
import { useNoIndex } from "@/site/components/primitives";

export default function NotFound() {
  // Signed in: back into the app, to the role's home page, not to the public site.
  const { user } = useSession();
  useNoIndex("Page not found");
  const home = user?.role ? ROLE_HOME[user.role] : null;
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="max-w-[420px] text-center">
        <Link to="/" aria-label="PAVE, home" className="inline-flex">
          <Brand />
        </Link>
        <h1 className="display-md mt-8">This page does not exist.</h1>
        <p className="mt-3 text-[14px] text-muted">The link may be old or mistyped.</p>
        <Button asChild className="mt-6">
          {home ? <Link to={home}>Back to PAVE</Link> : <Link to="/">Back to home</Link>}
        </Button>
      </div>
    </main>
  );
}
