import { SHOW_SAMPLE_PROFILE } from "@/site/config";
import { SAMPLE_PROFILE_HREF, SAMPLE_PROFILE_LINK, SAMPLE_PROFILE_LINK_LABEL } from "@/site/data/sample-profile-copy";

/** A link to the sample profile PDF, a static file. Not used on any page yet; nothing while SHOW_SAMPLE_PROFILE is off. */
export function SampleProfileLink({ className }: { className?: string }) {
  if (!SHOW_SAMPLE_PROFILE) return null;
  return (
    <a href={SAMPLE_PROFILE_HREF} type="application/pdf" aria-label={SAMPLE_PROFILE_LINK_LABEL} className={className}>
      {SAMPLE_PROFILE_LINK}
    </a>
  );
}
