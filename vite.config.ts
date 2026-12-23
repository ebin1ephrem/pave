import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["framework/**/*.test.ts", "src/**/*.test.{ts,tsx}", "supabase/functions/**/*.test.ts"],
    // Tests never talk to a real project: placeholders satisfy the client's required settings.
    env: { VITE_SUPABASE_URL: "https://test-project.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key" },
  },
});
