import { describe, expect, it, vi } from "vitest";

import { SourceQualityMonitor } from "../src/source-quality-monitor";

describe("source quality monitor", () => {
  it("does not auto-pause before minimum event volume is reached", () => {
    const now = vi.fn().mockReturnValue(new Date("2026-02-26T23:20:00.000Z"));
    const monitor = new SourceQualityMonitor(undefined, now);

    for (let index = 0; index < 199; index += 1) {
      monitor.recordOutcome({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "edge-a",
        success: index % 2 === 0,
      });
    }

    const snapshot = monitor.getSourceSnapshot({
      tenantId: "tenant-1",
      sourceType: "syslog",
      sourceId: "edge-a",
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.totalEvents).toBe(199);
    expect(snapshot?.autoPause).toBe(false);
  });

  it("emits autoPause alert when success rate drops below 95% over 10 minutes with >=200 events", () => {
    const now = vi.fn().mockReturnValue(new Date("2026-02-26T23:21:00.000Z"));
    const monitor = new SourceQualityMonitor(undefined, now);

    for (let index = 0; index < 189; index += 1) {
      monitor.recordOutcome({
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
        success: true,
      });
    }

    for (let index = 0; index < 10; index += 1) {
      monitor.recordOutcome({
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
        success: false,
        failureCategory: "schema",
      });
    }

    const breached = monitor.recordOutcome({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
      success: false,
      failureCategory: "transport",
    });

    expect(breached.snapshot).toMatchObject({
      totalEvents: 200,
      failedEvents: 11,
      autoPause: true,
    });
    expect(breached.snapshot.normalizationSuccessRate).toBeLessThan(0.95);
    expect(breached.snapshot.failureMix).toMatchObject({
      schema: 10,
      transport: 1,
    });

    expect(breached.alert).toMatchObject({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
      thresholdBreached: 0.95,
      totalEvents: 200,
      failedEvents: 11,
      autoPause: true,
      failureMix: {
        schema: 10,
        transport: 1,
      },
    });
  });

  it("uses a rolling 10-minute window for normalizationSuccessRate", () => {
    let nowValue = new Date("2026-02-26T23:30:00.000Z");
    const monitor = new SourceQualityMonitor(undefined, () => nowValue);

    monitor.recordOutcome({
      tenantId: "tenant-1",
      sourceType: "edr",
      sourceId: "sensor-01",
      success: false,
      failureCategory: "transport",
      timestamp: "2026-02-26T23:19:30.000Z",
    });

    nowValue = new Date("2026-02-26T23:30:00.000Z");
    monitor.recordOutcome({
      tenantId: "tenant-1",
      sourceType: "edr",
      sourceId: "sensor-01",
      success: true,
    });

    const snapshot = monitor.getSourceSnapshot({
      tenantId: "tenant-1",
      sourceType: "edr",
      sourceId: "sensor-01",
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.totalEvents).toBe(1);
    expect(snapshot?.successfulEvents).toBe(1);
    expect(snapshot?.failedEvents).toBe(0);
    expect(snapshot?.normalizationSuccessRate).toBe(1);
  });
});
