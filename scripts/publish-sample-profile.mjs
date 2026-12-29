// Puts the sample profile on the public site: copies the approved PDF from docs/samples/ into public/.
// Run it on purpose only, once Ebin has approved the sample, together with SHOW_SAMPLE_PROFILE = true in
// src/site/config.ts. No other script runs it, and scripts/check-bundle.sh fails while the switch is off
// and the PDF is in the build. To take the sample down again, delete the copy in public/.
import { copyFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const name = "pave-sample-profile-example-startup.pdf";
copyFileSync(resolve(root, "docs/samples", name), resolve(root, "public", name));
console.log(`Copied to public/${name}. It is served from the next build and deploy; set SHOW_SAMPLE_PROFILE = true to go with it.`);
