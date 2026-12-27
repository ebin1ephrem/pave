import { afterEach, describe, expect, it, vi } from "vitest";
import { corsHeaders } from "../../supabase/functions/_shared/cors";
import { functionHeaders, functionRegion } from "./function-region";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the function region header (VITE_FUNCTION_REGION)", () => {
  it("adds x-region when a region code is set, and nothing when unset or malformed", () => {
    expect(functionHeaders({ "Content-Type": "application/json" }, { VITE_FUNCTION_REGION: "eu-west-1" })).toEqual({
      "Content-Type": "application/json",
      "x-region": "eu-west-1",
    });
    for (const VITE_FUNCTION_REGION of [undefined, "", "  ", "ireland", "eu-west-1; drop", 42]) {
      expect(functionHeaders({ "Content-Type": "application/json" }, { VITE_FUNCTION_REGION })).toEqual({ "Content-Type": "application/json" });
    }
    expect(functionRegion({ VITE_FUNCTION_REGION: " EU-WEST-1 " })).toBe("eu-west-1");
  });

  it("is sent by every browser call to pave and lead: paveCall, the lead forms and the unsubscribe page", async () => {
    const calls: { url: string; headers: Headers }[] = [];
    const fake = async (url: string, init: RequestInit) => {
      calls.push({ url, headers: new Headers(init.headers) });
      return new Response('{"ok":true}', { status: 200 });
    };
    for (const region of ["eu-west-1", ""]) {
      vi.stubEnv("VITE_FUNCTION_REGION", region);
      vi.stubGlobal("fetch", fake);
      vi.resetModules();
      calls.length = 0;
      vi.doMock("@/lib/supabase", () => ({
        SUPABASE_URL: "https://test-project.supabase.co",
        supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } },
      }));
      const { paveCall } = await import("@/ops/api");
      const { submitDemoRequest } = await import("@/site/demo-request");
      const { stopReminders } = await import("@/site/unsubscribe");
      await paveCall("anything", {});
      await submitDemoRequest(
        { fullName: "A", workEmail: "a@example.org", organisation: "O", role: "R", orgType: "Incubator", country: "India", phone: "", volume: "", message: "", consent: true },
        { honeypot: "", language: null, utm: {}, turnstileToken: "x" },
        fake,
      );
      await stopReminders("abc.def", fake);
      expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/functions/v1/pave", "/functions/v1/lead", "/functions/v1/pave"]);
      for (const c of calls) expect(c.headers.get("x-region")).toBe(region || null);
      vi.doUnmock("@/lib/supabase");
    }
  });

  it("is allowed by the functions' CORS answer, so the browser preflight passes", () => {
    const allowed = corsHeaders("https://app.example.org", new Set(["https://app.example.org"]))["Access-Control-Allow-Headers"]!;
    expect(allowed.split(/,\s*/)).toContain("x-region");
  });
});
