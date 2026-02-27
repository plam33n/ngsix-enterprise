import { describe, expect, it } from "vitest";

import { buildDedupeKey, computeTimeBucket } from "../src/state/dedupe-key";
import { InMemorySuppressionStore } from "../src/state/suppression-store";

describe("dedupe/suppression runtime", () => {
  it("builds deterministic dedupe key from rule + tenant + entity + time bucket key tuple", () => {
    const bucket = computeTimeBucket("2026-02-27T10:00:08.000Z", 60_000);
    expect(bucket).toBe("2026-02-27T10:00:00.000Z");

    const key = buildDedupeKey({
      ruleId: "rule-1",
      tenantId: "tenant-a",
      entityKey: "host-1",
      eventTime: "2026-02-27T10:00:08.000Z",
      bucketMs: 60_000,
    });

    expect(key).toBe("rule-1|tenant-a|host-1|2026-02-27T10:00:00.000Z");
  });

  it("tracks suppression counters deterministically for repeated key matches", () => {
    const suppression = new InMemorySuppressionStore();
    const first = suppression.evaluate({
      dedupeKey: "rule-1|tenant-a|host-1|bucket",
      occurredAt: "2026-02-27T10:00:08.000Z",
      suppressionWindowMs: 15 * 60 * 1000,
      alertId: "alert-1",
      severity: 2,
      criticalContextHash: "ctx-1",
    });
    const second = suppression.evaluate({
      dedupeKey: "rule-1|tenant-a|host-1|bucket",
      occurredAt: "2026-02-27T10:05:08.000Z",
      suppressionWindowMs: 15 * 60 * 1000,
      alertId: "alert-2",
      severity: 2,
      criticalContextHash: "ctx-1",
    });

    expect(first.action).toBe("emit");
    expect(second.action).toBe("suppress");
    expect(second.referencedAlertId).toBe("alert-1");
    expect(second.state.suppressedCount).toBe(1);
  });

});
