import { describe, expect, it } from "vitest";

import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";
import {
  normalizeEnvelope,
  NormalizationError,
} from "../../ingest-normalizer/src/normalizer";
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

  it("returns source snapshot and most recent auto-pause alert payload", async () => {
    const monitor = createMonitor({
      minimumEvents: 5,
      minimumSuccessRate: 0.8,
    });
    const routes = registerSourceQualityRoutes({ monitor });

    const envelopeBase: SourceAttributedRawEnvelope = {
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
      receivedAt: "2026-02-26T23:39:00.000Z",
      rawPayload: { eventId: "evt-base" },
      parserVersionHint: "1.2.0",
    };

    const outcomes = [
      { eventId: "evt-ok-1", mode: "success" },
      { eventId: "evt-ok-2", mode: "success" },
      { eventId: "evt-ok-3", mode: "success" },
      { eventId: "evt-schema-1", mode: "schema" },
      { eventId: "evt-transport-1", mode: "transport" },
      { eventId: "evt-transport-2", mode: "transport" },
    ] as const;

    for (const outcome of outcomes) {
      await normalizeEnvelope({
        envelope: {
          ...envelopeBase,
          rawPayload: { eventId: outcome.eventId },
        },
        attempt: 1,
        sourceQualityMonitor: monitor,
        mapToCanonical: () => {
          if (outcome.mode === "schema") {
            return {
              class_uid: 1,
              category_uid: 1,
              type_uid: 1001,
              time: envelopeBase.receivedAt,
              metadata: {},
            };
          }
          if (outcome.mode === "transport") {
            const error = new Error("transport timeout") as NormalizationError;
            error.reasonCode = "INGEST_TRANSPORT_TIMEOUT";
            throw error;
          }
          return {
            class_uid: 1,
            category_uid: 1,
            type_uid: 1001,
            time: envelopeBase.receivedAt,
            metadata: {
              version: "1.7.0",
            },
          };
        },
        now: () => "2026-02-26T23:40:00.000Z",
      });
    }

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
            schema: 1,
            transport: 2,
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
            schema: 1,
            transport: 1,
          },
          triggeredAt: "2026-02-26T23:40:00.000Z",
        },
      },
    });
  });
});
