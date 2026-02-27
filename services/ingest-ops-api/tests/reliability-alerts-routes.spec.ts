import { describe, expect, it } from "vitest";

import { registerReliabilityAlertsRoutes } from "../src/routes/reliability-alerts";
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

describe("warning critical recovered consecutive transitions", () => {
  it("opens warning after 2 consecutive warning windows, escalates critical, and auto-recovers after 3 healthy windows", () => {
    const store = {
      snapshot: {
        state: "healthy" as const,
        consecutiveViolations: 0,
        consecutiveHealthy: 0,
        lastViolatingWindows: [] as string[],
      },
    };

    const queue = [
      { window: "5m-1", status: "warning" as const, reason: "warning_budget" },
      { window: "5m-2", status: "warning" as const, reason: "warning_budget" },
      { window: "5m-3", status: "critical" as const, reason: "critical_budget" },
      { window: "5m-4", status: "healthy" as const, reason: "within_threshold" },
      { window: "5m-5", status: "healthy" as const, reason: "within_threshold" },
      { window: "5m-6", status: "healthy" as const, reason: "within_threshold" },
    ];

    const routes = registerReliabilityAlertsRoutes({
      readModel: {
        getCurrentAlertSnapshot: () => store.snapshot,
        getLatestWindow: () => queue.shift() ?? null,
        saveSnapshot: (_request, snapshot) => {
          store.snapshot = snapshot;
        },
      },
    });

    const first = routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });
    expect(first.data.transition).toBe("none");
    expect(first.data.state).toBe("healthy");
    expect(first.data.counters.consecutiveViolations).toBe(1);

    const second = routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });
    expect(second.data.transition).toBe("warning");
    expect(second.data.state).toBe("warning");
    expect(second.data.lastViolatingWindows).toEqual(["5m-2"]);

    const third = routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });
    expect(third.data.transition).toBe("critical");
    expect(third.data.state).toBe("critical");
    expect(third.data.counters.consecutiveViolations).toBe(3);

    routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });
    routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });
    const recovered = routes.getReliabilityAlert({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });

    expect(recovered.data.transition).toBe("recovered");
    expect(recovered.data.state).toBe("healthy");
    expect(recovered.data.counters.consecutiveHealthy).toBe(3);
  });
});
