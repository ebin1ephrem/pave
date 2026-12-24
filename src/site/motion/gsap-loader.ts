/**
 * Loads GSAP and ScrollTrigger on first use, in their own chunk (gsap-bundle.ts), and registers the
 * plugin once: the bundle registers it when its module first runs, and the promise is shared, so
 * every later call gets the same instances. A failed load is not cached, so the next mount can try
 * again; until then the motion components stay in their static form.
 */

export type GsapModules = typeof import("./gsap-bundle");

let loading: Promise<GsapModules> | null = null;

export function loadGsap(): Promise<GsapModules> {
  loading ??= import("./gsap-bundle").catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
