import { describe, expect, it } from "vitest";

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
