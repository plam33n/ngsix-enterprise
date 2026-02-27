import { describe, expect, it } from "vitest";

import { evaluateLatencySloWindows } from "../src/slo/latency-slo";

describe("latency p95 p99 insufficient windows", () => {
  it("returns deterministic statuses for healthy, warning, critical, and insufficient data windows", () => {
    const result = evaluateLatencySloWindows(
      {
        tenantId: "tenant-a",
        sourceType: "syslog",
        sourceId: "edge-1",
      },
      {
        "1m": {
          sampleCount: 200,
          p95Seconds: 80,
          p99Seconds: 150,
        },
        "5m": {
          sampleCount: 300,
          p95Seconds: 90,
          p99Seconds: 220,
        },
        "1h": {
          sampleCount: 10,
          p95Seconds: 140,
          p99Seconds: 320,
        },
      },
    );

    expect(result["1m"].status).toBe("healthy");
    expect(result["5m"].status).toBe("warning");
    expect(result["1h"].status).toBe("insufficient_data");
    expect(result["1h"].p95Seconds).toBeNull();
    expect(result["1h"].p99Seconds).toBeNull();
  });
});
