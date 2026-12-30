import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { SessionProvider } from "@/auth/session";
import { PRIVACY_ROLES } from "@/account/privacy";
import AccountPrivacy from "@/pages/account/privacy";
import Aggregate from "@/pages/admin/aggregate";
import AdminAudit from "@/pages/admin/audit";
import { AreaBoundary, ErrorBoundary } from "@/components/patterns/error-boundary";
import { AdminAccessGate } from "@/components/admin/access-gate";
import AdminPrograms from "@/pages/admin/programs";
import AdminTenants from "@/pages/admin/tenants";
import CustomerManagers from "@/pages/customer/managers";
import CustomerPrograms from "@/pages/customer/programs";
import FounderAssessment from "@/pages/founder/assessment";
import FounderEvidence from "@/pages/founder/evidence";
import FounderForm from "@/pages/founder/form";
import FounderOverview from "@/pages/founder/overview";
import FounderPlan from "@/pages/founder/plan";
import FounderProfile from "@/pages/founder/profile";
import { RequireRole } from "@/pages/guard";
import ManagerCheckpoints from "@/pages/manager/checkpoints";
import Profiles from "@/pages/manager/profiles";
import Cohort from "@/pages/manager/cohort";
import EvidenceGaps from "@/pages/manager/gaps";
import StartupDetail from "@/pages/manager/startup-detail";
import ManagerStartups from "@/pages/manager/startups";
import NotFound from "@/pages/not-found";
import SectionPage from "@/pages/section";
import SignIn from "@/pages/sign-in";
import { SiteLayout } from "@/site/components/site-layout";
import About from "@/site/pages/about";
import Accessibility from "@/site/pages/accessibility";
import Demo from "@/site/pages/demo";
import Faq from "@/site/pages/faq";
import Framework from "@/site/pages/framework";
import Home from "@/site/pages/home";
import Legal from "@/site/pages/legal";
import PrivacyRequestPage from "@/site/pages/privacy-request";
import Pricing from "@/site/pages/pricing";
import Product from "@/site/pages/product";
import Unsubscribe from "@/site/pages/unsubscribe";
import WhoItsFor from "@/site/pages/who";

/** The style guide is a development tool: production builds neither route to it nor ship its code. */
const Styleguide = import.meta.env.DEV ? lazy(() => import("@/pages/styleguide")) : null;

/** One boundary at the root and one around each area below: a screen that fails shows the error page. */
export default function App() {
  return (
    <ErrorBoundary>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
            {/* Public website */}
            <Route element={<AreaBoundary />}>
              <Route element={<SiteLayout />}>
                <Route path="/" element={<Home />} />
                <Route path="/product" element={<Product />} />
                <Route path="/framework" element={<Framework />} />
                <Route path="/who-its-for" element={<WhoItsFor />} />
                <Route path="/pricing" element={<Pricing />} />
                <Route path="/about" element={<About />} />
                <Route path="/demo" element={<Demo />} />
                <Route path="/contact" element={<Demo />} />
                <Route path="/faq" element={<Faq />} />
                <Route path="/privacy" element={<Legal kind="privacy" />} />
                <Route path="/privacy-request" element={<PrivacyRequestPage />} />
                <Route path="/terms" element={<Legal kind="terms" />} />
                <Route path="/accessibility" element={<Accessibility />} />
                <Route path="/unsubscribe" element={<Unsubscribe />} />
              </Route>
            </Route>

            {/* App */}
            <Route element={<AreaBoundary />}>
              <Route path="/sign-in" element={<SignIn />} />
              {Styleguide ? (
                <Route
                  path="/styleguide"
                  element={
                    <Suspense fallback={null}>
                      <Styleguide />
                    </Suspense>
                  }
                />
              ) : null}
            </Route>
            <Route element={<AreaBoundary />}>
              <Route element={<RequireRole roles={["founder"]} />}>
                <Route path="/founder" element={<FounderOverview />} />
                <Route path="/founder/profile" element={<FounderProfile />} />
                <Route path="/founder/assessment" element={<FounderAssessment />} />
                <Route path="/founder/assessment/:type" element={<FounderForm />} />
                <Route path="/founder/plan" element={<FounderPlan />} />
                <Route path="/founder/evidence" element={<FounderEvidence />} />
                <Route path="/founder/*" element={<SectionPage />} />
              </Route>
            </Route>
            <Route element={<AreaBoundary />}>
              <Route element={<RequireRole roles={["manager", "customer_admin", "merstra_admin"]} />}>
                <Route path="/manager" element={<Cohort />} />
                <Route path="/manager/evidence-gaps" element={<EvidenceGaps />} />
                <Route path="/manager/profiles" element={<Profiles />} />
                <Route path="/manager/startups/:enrollmentId" element={<AdminAccessGate><StartupDetail /></AdminAccessGate>} />
                <Route path="/manager/startups/:enrollmentId/assessment/:type" element={<AdminAccessGate><FounderForm asManager /></AdminAccessGate>} />
              </Route>
              <Route element={<RequireRole roles={["manager", "customer_admin"]} />}>
                <Route path="/manager/startups" element={<ManagerStartups />} />
                <Route path="/manager/checkpoints" element={<ManagerCheckpoints />} />
              </Route>
            </Route>
            <Route element={<AreaBoundary />}>
              <Route element={<RequireRole roles={["customer_admin"]} />}>
                <Route path="/customer" element={<CustomerPrograms />} />
                <Route path="/customer/managers" element={<CustomerManagers />} />
              </Route>
            </Route>
            <Route element={<AreaBoundary />}>
              <Route element={<RequireRole roles={PRIVACY_ROLES} />}>
                <Route path="/account/privacy" element={<AccountPrivacy />} />
              </Route>
            </Route>
            <Route element={<AreaBoundary />}>
              <Route element={<RequireRole roles={["merstra_admin"]} />}>
                <Route path="/admin" element={<AdminTenants />} />
                <Route path="/admin/programs" element={<AdminPrograms />} />
                <Route path="/admin/aggregate" element={<Aggregate />} />
                <Route path="/admin/audit" element={<AdminAudit />} />
              </Route>
            </Route>
            <Route element={<AreaBoundary />}>
              {["/manager/*", "/customer/*", "/admin/*"].map((path) => (
                <Route key={path} path={path} element={<SectionPage />} />
              ))}
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </SessionProvider>
    </ErrorBoundary>
  );
}
