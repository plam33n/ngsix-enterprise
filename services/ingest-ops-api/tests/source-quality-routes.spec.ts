import { describe, expect, it } from "vitest";

import {
  SourceQualityMonitor,
  SourceQualityThresholds,
} from "../../ingest-normalizer/src/source-quality-monitor";
import { registerSourceQualityRoutes } from "../src/routes/source-quality";

function createMonitor(thresholds: Partial<SourceQualityThresholds> = {}): SourceQualityMonitor {
  return new SourceQualityMonitor(
    {
      minimumSuccessRate: thresholds.minimumSuccessRate ?? 0.95,
      rollingWindowMinutes: thresholds.rollingWindowMinutes ?? 10,
      minimumEvents: thresholds.minimumEvents ?? 200,
    },
    () => new Date("2026-02-26T23:40:00.000Z"),
  );
}

describe("source quality routes", () => {
  it("returns deterministic not-found payload for missing source state", () => {
    const monitor = createMonitor();
    const routes = registerSourceQualityRoutes({ monitor });

    const response = routes.getSourceQuality({
      tenantId: "tenant-1",
      sourceType: "syslog",
      sourceId: "edge-a",
    });

    expect(response).toMatchObject({
      ok: false,
      status: 404,
      error: {
        code: "INGEST_SOURCE_QUALITY_NOT_FOUND",
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "edge-a",
      },
    });
  });

  it("returns source snapshot and most recent auto-pause alert payload", () => {
    const monitor = createMonitor({
      minimumEvents: 5,
      minimumSuccessRate: 0.8,
    });
    const routes = registerSourceQualityRoutes({ monitor });

    for (let index = 0; index < 3; index += 1) {
      monitor.recordOutcome({
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
        success: true,
      });
    }
    for (let index = 0; index < 2; index += 1) {
      monitor.recordOutcome({
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
        success: false,
        failureCategory: "schema",
      });
    }
    monitor.recordOutcome({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
      success: false,
      failureCategory: "transport",
    });

    const response = routes.getSourceQuality({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
    });

    expect(response).toMatchObject({
      ok: true,
      status: 200,
      data: {
        snapshot: {
          tenantId: "tenant-1",
          sourceType: "cloud_audit",
          sourceId: "cloudtrail-main",
          totalEvents: 6,
          successfulEvents: 3,
          failedEvents: 3,
          autoPause: true,
          failureMix: {
            schema: 2,
            transport: 1,
          },
        },
        alert: {
          tenantId: "tenant-1",
          sourceType: "cloud_audit",
          sourceId: "cloudtrail-main",
          thresholdBreached: 0.8,
          observedSuccessRate: 0.6,
          totalEvents: 5,
          failedEvents: 2,
          autoPause: true,
          windowMinutes: 10,
          failureMix: {
            schema: 2,
          },
          triggeredAt: "2026-02-26T23:40:00.000Z",
        },
      },
    });
  });
});
