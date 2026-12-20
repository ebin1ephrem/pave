/**
 * Which of its four states the founder Overview shows. A failure wins over everything else, so a
 * failed load can never sit on "Loading…" for ever.
 */
export type OverviewState = "loading" | "error" | "empty" | "profile";

export function overviewState(input: {
  enrollment: "loading" | "ready" | "error";
  loadingProfile: boolean;
  profileFailed: boolean;
  hasProfile: boolean;
}): OverviewState {
  if (input.enrollment === "error" || input.profileFailed) return "error";
  if (input.enrollment === "loading" || input.loadingProfile) return "loading";
  return input.hasProfile ? "profile" : "empty";
}
