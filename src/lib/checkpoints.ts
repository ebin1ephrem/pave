import { useMemo } from "react";
import { useSession } from "@/auth/session";
import { checkpointLabel, enabledCheckpoints, type CheckpointSetup, type CheckpointType } from "@/founder/api";

/** The selected program's switched-on checkpoints and what they are called. */
export function useCheckpoints() {
  const { user, programId } = useSession();
  const setup: CheckpointSetup = user?.programs.find((p) => p.id === programId)?.checkpointSetup ?? "full";
  return useMemo(() => {
    const types = enabledCheckpoints(setup);
    const label = (t: CheckpointType) => checkpointLabel(t, setup);
    return { setup, types, label, options: types.map((t) => ({ value: t, label: label(t) })) };
  }, [setup]);
}
