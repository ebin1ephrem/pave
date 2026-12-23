import { contactFor } from "@/site/config";

/**
 * "Ask your program manager, or email us at x." The address comes only from SITE.contactEmail;
 * without one, only the first half is shown.
 */
export function WhoToContact({ ask = "Ask your program manager" }: { ask?: string }) {
  const email = contactFor("general");
  return (
    <>
      {ask}
      {email ? (
        <>
          , or email us at{" "}
          <a href={`mailto:${email}`} className="underline underline-offset-2 hover:text-ink">
            {email}
          </a>
        </>
      ) : null}
      .
    </>
  );
}
