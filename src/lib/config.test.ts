import { describe, expect, it } from "vitest";
import { readSupabaseEnv } from "./config";

describe("readSupabaseEnv", () => {
  it("returns both values, without a trailing slash", () => {
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co/", VITE_SUPABASE_PUBLISHABLE_KEY: "k" })).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: "k",
    });
  });
  it("names each missing variable", () => {
    expect(() => readSupabaseEnv({})).toThrow(/VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY/);
    expect(() => readSupabaseEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co" })).toThrow(/missing VITE_SUPABASE_PUBLISHABLE_KEY\./);
    expect(() => readSupabaseEnv({ VITE_SUPABASE_PUBLISHABLE_KEY: "k", VITE_SUPABASE_URL: "  " })).toThrow(/missing VITE_SUPABASE_URL\./);
  });
  it("refuses an address that is not a bare origin", () => {
    expect(() => readSupabaseEnv({ VITE_SUPABASE_URL: "abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "k" })).toThrow(/project address/);
  });
});
