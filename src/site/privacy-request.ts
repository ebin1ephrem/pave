// The public privacy request form (/privacy-request). Validation lives with the server code so the
// "lead" function runs exactly the same checks; this file adds the browser's submit.
export {
  isRequestType,
  PRIVACY_DETAILS_MAX,
  PRIVACY_REQUEST_NOTICE_VERSION,
  REQUEST_TYPE_LABEL,
  REQUEST_TYPES,
  validatePrivacyRequest,
  type PrivacyRequest,
  type PrivacyRequestErrors,
  type RequestType,
} from "../../supabase/functions/_shared/privacy-request";
import type { PrivacyRequest, PrivacyRequestErrors } from "../../supabase/functions/_shared/privacy-request";
import { submitLead, type SubmitExtras, type SubmitResult } from "./demo-request";

/** Shown once the request is stored. */
export const PRIVACY_THANK_YOU = "Thank you. We have your request and will reply by email within 14 days.";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Sends a "privacy_request" lead: name, email, request type and details only. No consent box and no
 * campaign tags (the server drops them anyway). Turnstile must use the action "privacy_request".
 */
export function submitPrivacyRequest(
  r: PrivacyRequest,
  extras: SubmitExtras,
  fetchFn: Fetch = fetch,
): Promise<SubmitResult<PrivacyRequestErrors>> {
  return submitLead<PrivacyRequestErrors>(
    "privacy_request",
    { fullName: r.fullName, workEmail: r.workEmail, requestType: r.requestType, details: r.details },
    { ...extras, utm: {} },
    fetchFn,
  );
}
