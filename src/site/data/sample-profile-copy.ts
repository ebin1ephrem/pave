/**
 * The words of the link to the sample profile (src/site/components/sample-profile-link.tsx), and nowhere else.
 * All of them are placeholders: pending Ebin. They show only while SHOW_SAMPLE_PROFILE (src/site/config.ts)
 * is true, and are left out of the published JavaScript while it is false.
 */
export const SAMPLE_PROFILE_LINK = "See a sample profile (PDF)"; // pending Ebin

/** The link's name for screen readers. It starts with the visible words, so voice control finds it by them. */
export const SAMPLE_PROFILE_LINK_LABEL = "See a sample profile (PDF): Example Startup, a fictional venture"; // pending Ebin

/** Where the PDF is served once `npm run publish:sample-profile` has copied it into public/. */
export const SAMPLE_PROFILE_HREF = "/pave-sample-profile-example-startup.pdf";
