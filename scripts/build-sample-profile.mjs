// Builds the sample Venture Progression Profile (fictional "Example Startup") into docs/samples/, which is
// committed but not served, with the app's own generator: src/reports/sample-profile.ts and renderStartupProfile().
// Run `npm run build:sample-profile` after changing the sample, the report layout or the framework, and
// commit the PDF. Only `npm run publish:sample-profile` puts it on the site. src/reports/sample-profile.test.ts fails when the committed file is out of date.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "..");

// The report code imports the app's database client. Nothing here talks to it: it gets placeholders, and
// envDir below points away from the project's environment files, so they are never read.
process.env.VITE_SUPABASE_URL = "https://sample-profile.invalid";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sample-profile-placeholder";

// The generator fetches its fonts by URL; here they are read from disk, and nothing else can be fetched.
globalThis.fetch = async (input) => {
  const path = String(input);
  if (!/^\/src\/assets\/pdf-fonts\/[\w-]+\.ttf$/.test(path)) throw new Error(`Unexpected request while building the sample: ${path}`);
  return new Response(readFileSync(resolve(root, path.slice(1))));
};

// Loads the TypeScript modules only: no port is opened.
const vite = await createServer({
  root,
  envDir: resolve(root, "scripts"),
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { SAMPLE_FILE_NAME, sampleMeta, sampleProfile } = await vite.ssrLoadModule("/src/reports/sample-profile.ts");
  const { renderStartupProfile } = await vite.ssrLoadModule("/src/reports/pdf.ts");
  const blob = await renderStartupProfile(sampleProfile(), sampleMeta());
  const bytes = Buffer.from(await blob.arrayBuffer());
  mkdirSync(resolve(root, "docs/samples"), { recursive: true });
  writeFileSync(resolve(root, "docs/samples", SAMPLE_FILE_NAME), bytes);
  console.log(`docs/samples/${SAMPLE_FILE_NAME}: ${Math.round(bytes.length / 1024)} KB`);
} finally {
  await vite.close();
}
