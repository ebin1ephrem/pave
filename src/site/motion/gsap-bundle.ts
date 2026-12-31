/**
 * GSAP and its ScrollTrigger plugin, in one chunk of their own. Imported only through the dynamic
 * import in gsap-loader.ts, never statically, so nothing loads GSAP until a public page mounts a
 * motion component with motion allowed. ScrollTrigger reads the scroll position inside the browser
 * to drive the animations; nothing here stores, logs or sends it.
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);
// A phone's address bar coming and going is not a new window: nothing is measured again for it (stage.ts).
ScrollTrigger.config({ ignoreMobileResize: true });

export { gsap, ScrollTrigger };
