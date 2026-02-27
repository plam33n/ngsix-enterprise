import { describe, expect, it } from "vitest";

import {
  evaluateReliabilityGate,
  reliabilityLoadGateContract,
} from "../../../infra/load/phase-06-reliability-slo";

describe("reliability load gate contract", () => {
  it("locks base and stress scenarios for 50k/30m and 60k/10m", () => {
    expect(reliabilityLoadGateContract.scenarios.base.rate).toBe(50000);
    expect(reliabilityLoadGateContract.scenarios.base.duration).toBe("30m");
    expect(reliabilityLoadGateContract.scenarios.stress.rate).toBe(60000);
    expect(reliabilityLoadGateContract.scenarios.stress.duration).toBe("10m");
  });

  it("passes when loss and latency remain within gate thresholds", () => {
    const result = evaluateReliabilityGate({
      scenario: "base",
      lossPct: 0.0008,
      p95Seconds: 100,
      p99Seconds: 250,
    });

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("fails if critical-loss or latency thresholds are breached", () => {
    const result = evaluateReliabilityGate({
      scenario: "stress",
      lossPct: 0.002,
      p95Seconds: 130,
      p99Seconds: 320,
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual([
      "loss_pct>0.001",
      "p95_seconds>120",
      "p99_seconds>300",
    ]);
  });
});
