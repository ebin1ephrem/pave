import { describe, expect, it } from "vitest";
import { checkpointLabel, enabledCheckpoints } from "./api";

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
