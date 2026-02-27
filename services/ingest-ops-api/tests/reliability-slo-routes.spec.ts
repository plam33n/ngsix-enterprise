import { describe, expect, it } from "vitest";

import { registerReliabilitySloRoutes } from "../src/routes/reliability-slo";
import { rollupIngestSloWindows } from "../src/slo/window-rollup";

describe("reliability slo rollup window lossPct", () => {
  it("returns deterministic fixed-window records and lossPct semantics", () => {
    const rolled = rollupIngestSloWindows(
      {
        tenantId: "tenant-a",
        sourceType: "syslog",
        sourceId: "edge-1",
      },
      {
        "1m": {
          events_in: 100,
          parsed_ok: 100,
          normalized_ok: 100,
          dlq: 0,
          replayed: 0,
          dropped: 0,
        },
        "5m": {
          events_in: 1000,
          parsed_ok: 998,
          normalized_ok: 998,
          dlq: 0,
          replayed: 0,
          dropped: 1,
        },
        "1h": {
          events_in: 0,
          parsed_ok: 0,
          normalized_ok: 0,
          dlq: 0,
          replayed: 0,
          dropped: 0,
        },
      },
    );

    expect(Object.keys(rolled)).toEqual(["1m", "5m", "1h"]);
    expect(rolled["1m"].lossPct).toBe(0);
    expect(rolled["5m"].lossPct).toBe(0.001);
    expect(rolled["5m"].status).toBe("critical");
    expect(rolled["1h"].lossPct).toBeNull();
    expect(rolled["1h"].status).toBe("insufficient_data");
  });
});

describe("reliability slo route status tenant source", () => {
  const counters = {
    "1m": {
      events_in: 100,
      parsed_ok: 99,
      normalized_ok: 99,
      dlq: 0,
      replayed: 0,
      dropped: 0,
    },
    "5m": {
      events_in: 1000,
      parsed_ok: 999,
      normalized_ok: 999,
      dlq: 0,
      replayed: 0,
      dropped: 1,
    },
    "1h": {
      events_in: 10000,
      parsed_ok: 9990,
      normalized_ok: 9990,
      dlq: 0,
      replayed: 0,
      dropped: 2,
    },
  } as const;

  it("returns deterministic not-found payload for missing tenant/source metrics", () => {
    const routes = registerReliabilitySloRoutes({
      readModel: {
        getWindowCounters: () => null,
      },
    });

    const response = routes.getReliabilitySlo({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
    });

    expect(response).toMatchObject({
      ok: false,
      status: 404,
      error: {
        code: "INGEST_SLO_NOT_FOUND",
        tenantId: "tenant-a",
        sourceType: "syslog",
        sourceId: "edge-1",
      },
    });
  });

  it("returns deterministic status and threshold payloads for requested fixed windows", () => {
    const routes = registerReliabilitySloRoutes({
      readModel: {
        getWindowCounters: () => counters,
      },
    });

    const response = routes.getReliabilitySlo({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
      windows: ["5m"],
    });

    expect(response.ok).toBe(true);
    if (!response.ok) {
      return;
    }

    expect(Object.keys(response.data.windows)).toEqual(["5m"]);
    expect(response.data.windows["5m"]).toMatchObject({
      tenantId: "tenant-a",
      sourceType: "syslog",
      sourceId: "edge-1",
      status: "critical",
      threshold: {
        metric: "lossPct",
        target: 0.001,
        appliesToWindow: "5m",
      },
    });
  });
});
