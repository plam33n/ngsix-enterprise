export const reliabilityLoadGateContract = {
  phase: "06",
  scenarios: {
    base: {
      executor: "constant-arrival-rate",
      rate: 50000,
      timeUnit: "1s",
      duration: "30m",
      preAllocatedVUs: 500,
      maxVUs: 1000,
    },
    stress: {
      executor: "constant-arrival-rate",
      rate: 60000,
      timeUnit: "1s",
      duration: "10m",
      preAllocatedVUs: 600,
      maxVUs: 1200,
    },
  },
  thresholds: {
    criticalLossPctMax: 0.001,
    latencyP95SecondsMax: 120,
    latencyP99SecondsMax: 300,
  },
};

export function evaluateReliabilityGate(result) {
  const failures = [];

  if (result.lossPct > reliabilityLoadGateContract.thresholds.criticalLossPctMax) {
    failures.push(`loss_pct>${reliabilityLoadGateContract.thresholds.criticalLossPctMax}`);
  }
  if (result.p95Seconds > reliabilityLoadGateContract.thresholds.latencyP95SecondsMax) {
    failures.push(`p95_seconds>${reliabilityLoadGateContract.thresholds.latencyP95SecondsMax}`);
  }
  if (result.p99Seconds > reliabilityLoadGateContract.thresholds.latencyP99SecondsMax) {
    failures.push(`p99_seconds>${reliabilityLoadGateContract.thresholds.latencyP99SecondsMax}`);
  }

  return {
    ok: failures.length === 0,
    phase: reliabilityLoadGateContract.phase,
    scenario: result.scenario,
    thresholds: reliabilityLoadGateContract.thresholds,
    observed: {
      lossPct: result.lossPct,
      p95Seconds: result.p95Seconds,
      p99Seconds: result.p99Seconds,
    },
    failures,
  };
}
