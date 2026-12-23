import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { hasAuthLinkError, LINK_EXPIRED, withoutAuthError } from "@/auth/link-error";
import { ROLE_HOME, ROLE_LABEL, useSession, type Role } from "@/auth/session";
import { Notice } from "@/components/patterns/notice";
import { useNoIndex } from "@/site/components/primitives";
import { Brand } from "@/components/shell/brand";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label } from "@/components/ui/input";

const PREVIEW_ROLES: Role[] = ["founder", "manager", "customer_admin", "merstra_admin"];

export default function SignIn() {
  const { loading, user, signInWithEmail, previewAs } = useSession();
  useNoIndex("Sign in");
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  // An expired or already-used link lands here with an auth error in the URL. Say so in our own
  // words, then take the error out of the address so a reload or a shared link does not repeat it.
  const [linkExpired, setLinkExpired] = useState(() => hasAuthLinkError(location.hash, location.search));
  useEffect(() => {
    if (!hasAuthLinkError(location.hash, location.search)) return;
    setLinkExpired(true);
    const clean = withoutAuthError(location.hash, location.search);
    navigate(`/sign-in${clean.search}${clean.hash}`, { replace: true });
  }, [location.hash, location.search, navigate]);

  if (!loading && user) return <Navigate to={user.role ? ROLE_HOME[user.role] : "/founder"} replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    setLinkExpired(false);
    const problem = await signInWithEmail(email.trim());
    setSending(false);
    if (problem) setError(problem);
    else setSentTo(email.trim());
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_44%]">
      <div className="flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-[380px]">
          <Brand className="mb-11" />
          {sentTo ? (
            <div role="status">
              <h1 className="text-[30px] leading-[1.1] font-medium tracking-[-0.035em]">Check your email</h1>
              <Hint className="mt-2">
                We sent a sign-in link to <span className="font-medium text-ink">{sentTo}</span>. It opens PAVE in this
                browser and can be used once.
              </Hint>
              <Button variant="secondary" size="sm" className="mt-6" onClick={() => setSentTo(null)}>
                Use a different email
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-[30px] leading-[1.1] font-medium tracking-[-0.035em]">Sign in</h1>
              <Hint className="mt-2">Enter your email and we will send you a sign-in link.</Hint>
              {linkExpired ? (
                <div className="mt-5">
                  <Notice tone="warn">{LINK_EXPIRED}</Notice>
                </div>
              ) : null}

              <form onSubmit={onSubmit} className="mt-8 grid gap-4" noValidate>
                <div>
                  <Label htmlFor="email">Work email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@organisation.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? "sign-in-error" : undefined}
                    required
                  />
                </div>
                <Button type="submit" disabled={sending || !email.includes("@")}>
                  {sending ? "Sending…" : "Send sign-in link"}
                </Button>
                {error ? (
                  <p id="sign-in-error" role="alert" className="text-[13px] text-danger">
                    {error}
                  </p>
                ) : null}
              </form>
            </>
          )}

          {import.meta.env.DEV ? (
            <div className="mt-10 border-t border-line pt-6">
              <p className="eyebrow">Development preview</p>
              <Hint className="mt-1.5">
                Open the app shell as a sample user, without data. Not available in production builds.
              </Hint>
              <div className="mt-3 flex flex-wrap gap-2">
                {PREVIEW_ROLES.map((role) => (
                  <Button
                    key={role}
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      previewAs(role);
                      navigate(ROLE_HOME[role]);
                    }}
                  >
                    {ROLE_LABEL[role]}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <aside className="on-dark hidden bg-ink p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="dot-grid-dark h-24 rounded-[12px] opacity-40" />
        <div>
          <p className="text-[26px] leading-[1.15] font-medium tracking-[-0.03em] text-on-dark">
            Where a venture stands, and what shows it.
          </p>
          <p className="mt-4 max-w-[38ch] text-[14px] leading-relaxed text-on-dark-muted">
            Six dimensions, nine stages, three checkpoints. Early stages are answered in writing. Later stages need attached proof that a program manager can open.
          </p>
        </div>
        <p className="text-[12px] tracking-[0.06em] text-on-dark-faint uppercase">Venture Progression Assessment</p>
      </aside>
    </main>
  );
}
