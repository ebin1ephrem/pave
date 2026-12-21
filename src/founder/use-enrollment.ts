import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/auth/session";
import { loadEnrollment, type Enrollment } from "@/founder/api";

export interface EnrollmentState {
  status: "loading" | "ready" | "error";
  enrollment: Enrollment | null;
}

/**
 * The founder's enrollment in the selected program, for the founder pages. `reload` loads it again
 * (the "Try again" after a failed load).
 */
export function useEnrollment(): EnrollmentState & { reload: () => void } {
  const { user, programId } = useSession();
  const [state, setState] = useState<EnrollmentState>({ status: "loading", enrollment: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!programId || user?.preview) return setState({ status: "ready", enrollment: null });
    let cancelled = false;
    setState({ status: "loading", enrollment: null });
    loadEnrollment(programId)
      .then((enrollment) => !cancelled && setState({ status: "ready", enrollment }))
      .catch(() => !cancelled && setState({ status: "error", enrollment: null }));
    return () => {
      cancelled = true;
    };
  }, [programId, user?.preview, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
