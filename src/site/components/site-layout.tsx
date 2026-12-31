import { ArrowRight, Menu, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { ROLE_HOME, useSession } from "@/auth/session";
import { Brand } from "@/components/shell/brand";
import { Button } from "@/components/ui/button";
import { PageTransition } from "@/lib/page-transition";
import { cn } from "@/lib/utils";
import { SITE, contactFor } from "@/site/config";
import { useStage } from "@/site/motion/stage";
import { useReveal } from "@/site/reveal";
import { placeOf, rememberPlace, restorePlace, takeOverRestoration } from "@/site/scroll-restore";
import { goToAnchor } from "@/site/smooth-scroll";
import { Closing, ClosingGlass } from "./closing";
import { CookieNotice, openCookieSettings } from "./cookie-notice";
import { FooterQuestionForm } from "./footer-question";
import { FooterStart } from "./footer-start";
import { Offices } from "./primitives";
import { BackToTop, ScrollProgress, useInert, useScrollChrome } from "./scroll-chrome";
import { SiteAnalytics } from "./site-analytics";
import { SiteCursor } from "./site-cursor";

const NAV = [
  { to: "/product", label: "Product" },
  { to: "/framework", label: "Framework" },
  { to: "/who-its-for", label: "Who it's for" },
  { to: "/pricing", label: "Pricing" },
  { to: "/about", label: "About" },
];

export const FOOTER: { title: string; links: { to: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { to: "/product", label: "How it works" },
      { to: "/product#founder-assessment", label: "Founder assessment" },
      { to: "/product#dashboard", label: "Program dashboard" },
      { to: "/product#profile", label: "Venture Progression Profile" },
      { to: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Framework",
    links: [
      { to: "/framework", label: "Overview" },
      { to: "/framework#dimensions", label: "Six dimensions" },
      { to: "/framework#stages", label: "Nine stages" },
      { to: "/framework#scoring", label: "Scoring rules" },
    ],
  },
  {
    title: "Who it's for",
    links: [
      { to: "/who-its-for#incubators", label: "Incubators" },
      { to: "/who-its-for#accelerators", label: "Accelerators" },
      { to: "/who-its-for#universities", label: "Universities" },
      { to: "/who-its-for#government", label: "Government programs" },
    ],
  },
  {
    title: "Company",
    links: [
      { to: "/about", label: "About Merstra" },
      { to: "/demo", label: "Contact" },
      { to: "/faq", label: "FAQ" },
      { to: "/privacy", label: "Privacy" },
      { to: "/privacy-request", label: "Privacy request" },
      { to: "/terms", label: "Terms" },
      { to: "/accessibility", label: "Accessibility" },
      { to: "/sign-in", label: "Sign in" },
    ],
  },
];

/**
 * Scrolls to the top on navigation, or to the #hash target when there is one. Before paint, so the
 * reveals (useReveal, which runs after it) measure the page where it will be shown. A #hash on the
 * page already open glides there (smooth-scroll.ts; instant with reduced motion); a new page jumps.
 * Either way focus moves to the target, so keyboard users continue from there.
 *
 * Back and Forward return to where that page was left (scroll-restore.ts): its position is noted as it is
 * left, before the page changes.
 */
function ScrollManager() {
  const { pathname, hash, key } = useLocation();
  const back = useNavigationType() === "POP";
  const shown = useRef<{ path: string; hash: string } | null>(null);
  useLayoutEffect(() => takeOverRestoration(window.history), []);
  useLayoutEffect(() => {
    const place = back ? placeOf(key) : undefined;
    const stop = place === undefined ? null : restorePlace(place);
    return () => {
      // Left again before it was back in place: the place noted before still holds.
      if (!stop?.()) rememberPlace(key, window.scrollY);
    };
    // One history entry, once: `back` only ever changes together with the entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useLayoutEffect(() => {
    const samePage = shown.current?.path === pathname;
    // The same address again is not a move.
    if (samePage && shown.current?.hash === hash) return;
    shown.current = { path: pathname, hash };
    if (back && placeOf(key) !== undefined) return;
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        goToAnchor(el, { smooth: samePage });
        // A page that has just opened gets its held scenes' full height (page-scenes.css) in the same update, but
        // after this: once more when that is done, before anything is drawn.
        if (!samePage) queueMicrotask(() => el.isConnected && goToAnchor(el, { smooth: false }));
        return;
      }
    }
    window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hash]);
  return null;
}

const HOME_LINK_ID = "site-home";

/**
 * Full-width bar at the top of the page; past 40px of scroll it becomes a centred, translucent
 * pill detached from the top. On small screens the pill holds the logo and a menu button that
 * opens a drawer. Only transform and opacity animate (index.css, "Public site").
 */
function SiteHeader({ floating }: { floating: boolean }) {
  const { user } = useSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useInert<HTMLElement>(!open);
  const home = user ? (user.role ? ROLE_HOME[user.role] : "/founder") : "/sign-in";

  useEffect(() => setOpen(false), [pathname]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) toggle.current?.focus();
  };

  return (
    <header
      data-floating={floating || open}
      className="site-header sticky top-0 z-40 h-16"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) close(true);
      }}
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-[8px] bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div aria-hidden="true" className="site-header-bar site-glass absolute inset-0 border-b border-line" />
      <div className="site-header-row page-shell relative h-16">
        <div
          aria-hidden="true"
          className="site-header-pill site-glass absolute inset-x-2 inset-y-1.5 rounded-full border border-line shadow-[var(--shadow-float)] md:inset-x-2.5 lg:inset-x-5"
        />
        <div className="relative flex h-full items-center justify-between gap-6">
          <Link id={HOME_LINK_ID} to="/" className="inline-flex items-center rounded-full" aria-label="PAVE, home">
            <Brand />
          </Link>

          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        "relative inline-flex h-9 items-center rounded-full px-3.5 text-[13.5px] hover:text-ink",
                        isActive ? "font-medium text-ink" : "text-muted-strong",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {item.label}
                        {isActive ? (
                          <span aria-hidden="true" className="absolute inset-x-3.5 bottom-1 h-[2px] rounded-full bg-accent" />
                        ) : null}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="hidden items-center gap-2 lg:flex">
            <Button asChild variant="ghost" size="sm" className="rounded-full text-muted-strong">
              <Link to={home}>{user ? "Open PAVE" : "Sign in"}</Link>
            </Button>
            <Button asChild size="sm" className="rounded-full">
              <Link to="/demo">Book a demo</Link>
            </Button>
          </div>

          {/* The pill is 52px tall and this button 44px, so 4px all round when the button is concentric with the
              pill's rounded end. The pill edge is 8px (10px from 768px) from the screen edge and the content edge
              20px (24px), so the button moves out by 8px (10px). */}
          <button
            ref={toggle}
            type="button"
            className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-full hover:bg-subtle md:-mr-2.5 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </button>
        </div>
      </div>

      <nav
        ref={drawer}
        id="mobile-nav"
        aria-label="Main"
        data-open={open}
        className="site-drawer absolute inset-x-3 top-[calc(100%+var(--site-float-offset)+6px)] rounded-[22px] border border-line bg-canvas p-3 shadow-[var(--shadow-lifted)] md:inset-x-auto md:right-6 md:w-[340px] lg:hidden"
      >
        <ul className="grid gap-1">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                onClick={() => close(false)}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-11 items-center gap-2.5 rounded-[14px] px-3.5 text-[15px]",
                    isActive ? "bg-subtle font-medium text-ink" : "text-ink hover:bg-subtle",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? <span aria-hidden="true" className="size-1.5 rounded-full bg-accent ring-1 ring-ink" /> : null}
                    {item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
          <li className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
            <Button asChild variant="secondary" className="rounded-full">
              <Link to={home} onClick={() => close(false)}>{user ? "Open PAVE" : "Sign in"}</Link>
            </Button>
            <Button asChild className="rounded-full">
              <Link to="/demo" onClick={() => close(false)}>Book a demo</Link>
            </Button>
          </li>
        </ul>
      </nav>
    </header>
  );
}

/** The footer. On the home page the same details stand under a start of their own (footer-start.tsx), which has
 *  "Ask a question" in it. */
export function SiteFooter({ home = false }: { home?: boolean }) {
  const email = contactFor("general");
  return (
    <footer className={cn("on-dark bg-ink text-on-dark", home && "home-footer")} data-home-footer={home ? "" : undefined}>
      {home ? (
        <div className="footer-ask page-shell">
          <FooterStart />
        </div>
      ) : null}
      <div className="page-shell py-16 md:py-20">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Link to="/" aria-label="PAVE, home" className="inline-flex">
              <Brand className="text-on-dark" />
            </Link>
            <p className="mt-4 max-w-[34ch] text-[14px] leading-relaxed text-on-dark-muted">
              PAVE is the Venture Progression Assessment tool.
            </p>
            {email ? (
              <p className="mt-3 text-[13.5px]">
                <a href={`mailto:${email}`} className="text-on-dark-muted underline underline-offset-2 transition-colors hover:text-on-dark">
                  {email}
                </a>
              </p>
            ) : null}
            {home ? null : <FooterQuestionForm />}
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {FOOTER.map((col) => (
              <div key={col.title}>
                <p className="text-[11px] font-semibold tracking-[0.09em] text-on-dark-faint uppercase">{col.title}</p>
                <ul className="mt-4 grid gap-2.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <Link to={l.to} className="site-link text-[13.5px] text-on-dark-muted transition-colors hover:text-on-dark">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-line pt-6 text-[12.5px] text-on-dark-faint sm:flex-row sm:justify-between">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>© 2026 Merstra Foundation</span>
            <button
              type="button"
              onClick={openCookieSettings}
              className="cursor-pointer text-on-dark-muted underline underline-offset-2 transition-colors hover:text-on-dark max-sm:min-h-11"
            >
              Cookie settings
            </button>
          </p>
          {SITE.officesConfirmed ? <p><Offices offices={SITE.offices} /></p> : null}
        </div>
      </div>
    </footer>
  );
}

/** Pages that end without the call-to-action band: it would point to the page itself, or it would
 * sell to someone who came only to change their email settings. */
const NO_CTA_BAND = ["/demo", "/unsubscribe"];

/** True when the closing band should show on this path (a trailing slash makes no difference). */
export const showsCtaBand = (pathname: string) => !NO_CTA_BAND.includes(pathname.replace(/\/+$/, "") || "/");

/** What the closing band says. On the home page its closing card (closing.tsx) says the same. */
function CtaWords({ framework = true }: { framework?: boolean }) {
  return (
    <div className="relative max-w-[640px]">
      <h2 className="display-md">Run your next cohort on evidence.</h2>
      <p className="mt-4 max-w-[52ch] text-[16px] leading-relaxed text-on-dark-muted">
        Start with one cohort. See where every startup stands at Benchmark, and prove what changed by Endline.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild variant="accent" size="lg">
          <Link to="/demo">
            Book a demo <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        {framework ? (
          <Button asChild size="lg" className="border-white/15 bg-transparent hover:bg-white/5">
            <Link to="/framework">See the framework</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Repeating call-to-action band at the bottom of the public pages. On the framework page the
 * second button, which would link to the page itself, is left out. */
export function CtaBand({ pathname = "/" }: { pathname?: string }) {
  const onFramework = pathname.replace(/\/+$/, "") === "/framework";
  // On the home page the band rises in as the sections above it do.
  const home = pathname === "/";
  return (
    <section className="py-16 md:py-24">
      <div className="page-shell">
        <div
          data-reveal={home ? "" : undefined}
          className={cn("on-dark relative rounded-[22px] bg-ink px-6 py-14 text-on-dark md:px-14 md:py-20", home ? "[--reveal-duration:320ms]" : "overflow-hidden")}
        >
          {/* The home page's card is glass, with or without motion (closing.tsx). */}
          {home && <ClosingGlass />}
          <CtaWords framework={!onFramework} />
        </div>
      </div>
    </section>
  );
}

export function SiteLayout() {
  const { progressRef, floating, pastScreen, restRef } = useScrollChrome();
  const siteRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  // How the home page's pinned sections stand in this window (home-touch.css).
  const stage = useStage();
  const held = pathname === "/" && stage.fits;
  useReveal(siteRef, pathname);
  return (
    <div
      ref={siteRef}
      className="site flex min-h-dvh flex-col"
      data-home={pathname === "/" ? "" : undefined}
      data-stage={held ? stage.layout : undefined}
      data-hold={held ? stage.held : undefined}
      style={held && stage.touch ? ({ "--screen-h": `${stage.height}px`, "--screen-full": `${stage.full}px` } as CSSProperties) : undefined}
    >
      <ScrollProgress barRef={progressRef} />
      <ScrollManager />
      <SiteHeader floating={floating} />
      <main id="main" className="flex-1">
        <PageTransition routeKey={pathname}>
          <Outlet />
          {pathname === "/" ? <Closing band={<CtaBand pathname="/" />} words={<CtaWords />} /> : showsCtaBand(pathname) ? <CtaBand pathname={pathname} /> : null}
        </PageTransition>
      </main>
      <SiteFooter home={pathname === "/"} />
      <BackToTop shown={pastScreen} focusId={HOME_LINK_ID} restRef={restRef} />
      <CookieNotice />
      <SiteAnalytics />
      <SiteCursor />
    </div>
  );
}
