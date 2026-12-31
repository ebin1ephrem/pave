import { Link } from "react-router-dom";
import { ROLE_HOME, useSession } from "@/auth/session";
import { MessagePage } from "@/components/patterns/message-page";
import { Button } from "@/components/ui/button";
import { useNoIndex } from "@/site/components/primitives";

export default function NotFound() {
  // Signed in: back into the app, to the role's home page, not to the public site.
  const { user } = useSession();
  useNoIndex("Page not found");
  const home = user?.role ? ROLE_HOME[user.role] : null;
  return (
    <MessagePage
      logo={(brand) => (
        <Link to="/" aria-label="PAVE, home" className="inline-flex">
          {brand}
        </Link>
      )}
      title="This page does not exist."
      body="The link may be old or mistyped."
    >
      <Button asChild className="mt-6">
        {home ? <Link to={home}>Back to PAVE</Link> : <Link to="/">Back to home</Link>}
      </Button>
    </MessagePage>
  );
}
