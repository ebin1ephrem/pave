import { describe, expect, it } from "vitest";
import { checkpointLabel, enabledCheckpoints, nextCheckpoint, reportsChange } from "./api";

describe("checkpoint setup", () => {
  it("runs all three checkpoints by default", () => {
    expect(enabledCheckpoints()).toEqual(["benchmark", "midline", "endline"]);
    expect(enabledCheckpoints("full")).toEqual(["benchmark", "midline", "endline"]);
  });

  it("drops Midline for Benchmark and Endline", () => {
    expect(enabledCheckpoints("benchmark_endline")).toEqual(["benchmark", "endline"]);
  });

  it("keeps only the Benchmark for an evaluation", () => {
    expect(enabledCheckpoints("evaluation")).toEqual(["benchmark"]);
  });

  it("shows the Benchmark as Evaluation only in an evaluation program", () => {
    expect(checkpointLabel("benchmark", "evaluation")).toBe("Evaluation");
    expect(checkpointLabel("benchmark", "benchmark_endline")).toBe("Benchmark");
    expect(checkpointLabel("benchmark")).toBe("Benchmark");
    expect(checkpointLabel("endline", "benchmark_endline")).toBe("Endline");
  });
});

describe("nextCheckpoint", () => {
  it("is the next switched-on checkpoint, or none after the program's last", () => {
    expect(nextCheckpoint("benchmark")).toBe("midline");
    expect(nextCheckpoint("midline", "full")).toBe("endline");
    expect(nextCheckpoint("endline", "full")).toBeNull();
    expect(nextCheckpoint("benchmark", "benchmark_endline")).toBe("endline");
    // An Evaluation-only program has nothing after its single checkpoint, so no later checkpoint is named.
    expect(nextCheckpoint("benchmark", "evaluation")).toBeNull();
    expect(nextCheckpoint("midline", "benchmark_endline")).toBeNull();
  });
});

describe("reportsChange", () => {
  it("reports Benchmark to Endline change only when the program runs an Endline", () => {
    expect(reportsChange()).toBe(true);
    expect(reportsChange("full")).toBe(true);
    expect(reportsChange("benchmark_endline")).toBe(true);
    expect(reportsChange("evaluation")).toBe(false);
  });
});
