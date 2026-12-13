import { SITE } from "./config";

// The form's validation lives with the server code so the "lead" function runs exactly the same
// checks. It has no imports and no environment access, so the browser can use it too.
export {
  type DemoErrors,
  type DemoRequest,
  ORG_TYPES,
  validateDemoRequest,
  VOLUMES,
} from "../../supabase/functions/_shared/demo-validation";
import type { DemoRequest } from "../../supabase/functions/_shared/demo-validation";

/**
 * Sends the request to VITE_DEMO_ENDPOINT as JSON. Returns true on a 2xx response.
 * With no endpoint configured, development builds simulate success; production builds fail
 * so the visitor sees the error message rather than a false confirmation.
 */
export async function submitDemoRequest(r: DemoRequest): Promise<boolean> {
  if (!SITE.demoEndpoint) {
    if (import.meta.env.DEV) {
      console.info("[demo request] No VITE_DEMO_ENDPOINT set; simulating success.", r);
      await new Promise((res) => setTimeout(res, 400));
      return true;
    }
    return false;
  }
  try {
    const res = await fetch(SITE.demoEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...r, submittedAt: new Date().toISOString() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
