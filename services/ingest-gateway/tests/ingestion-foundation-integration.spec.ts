import { describe, expect, it } from "vitest";

import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";
import {
  INGEST_SOURCE_TYPES,
  IngestSourceType,
} from "../../../packages/ingest-contracts/src/source-types";
import { normalizeEnvelope, NormalizationError } from "../../ingest-normalizer/src/normalizer";
import { SourceQualityMonitor } from "../../ingest-normalizer/src/source-quality-monitor";
import { registerSourceQualityRoutes } from "../../ingest-ops-api/src/routes/source-quality";
import { registerIngestRoutes } from "../src/routes/ingest";
import { InMemorySourceOnboardingStore } from "../src/source-onboarding-store";

type SourceInput = {
  sourceType: IngestSourceType;
  sourceId: string;
  eventId: string;
};

const SOURCE_INPUTS: SourceInput[] = [
  {
    sourceType: "syslog",
    sourceId: "syslog-edge-a",
    eventId: "evt-syslog-1",
  },
  {
    sourceType: "windows_event",
    sourceId: "win-host-01",
    eventId: "evt-win-1",
  },
  {
    sourceType: "cloud_audit",
    sourceId: "sensor-001",
    eventId: "evt-cloud-1",
  },
  {
    sourceType: "edr",
    sourceId: "sensor-001",
    eventId: "evt-edr-1",
  },
];

function createEnabledSourceStore(): InMemorySourceOnboardingStore {
  const store = new InMemorySourceOnboardingStore();
  for (const input of SOURCE_INPUTS) {
    store.setTenantSourceState({
      tenantId: "tenant-1",
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      readiness: {
        trailingWindowMinutes: 15,
        sampleEvents: 1000,
        parseSuccessRate: 0.997,
        schemaConformanceRate: 0.992,
        transportDeliveryRate: 0.999,
        measuredAt: "2026-02-26T22:00:00.000Z",
      },
      enabled: true,
      enabledFrom: "2026-02-26T22:00:00.000Z",
      updatedAt: "2026-02-26T22:00:00.000Z",
    });
  }
  return store;
}

function toCanonicalEvent(envelope: SourceAttributedRawEnvelope): Record<string, unknown> {
  const payload = envelope.rawPayload as Record<string, unknown>;
  const eventId = String(payload.eventId);
  return {
    tenantId: envelope.tenantId,
    sourceType: envelope.sourceType,
    sourceId: envelope.sourceId,
    eventId,
    fingerprint: `${envelope.tenantId}:${envelope.sourceType}:${envelope.sourceId}:${eventId}`,
    class_uid: 4001,
    category_uid: 4,
    type_uid: 400101,
    time: envelope.receivedAt,
    metadata: {
      version: "1.7.0",
    },
    ocsf: {
      class_name: "Network Activity",
      category_name: "Network",
      type_name: `${envelope.sourceType}-normalized`,
    },
  };
}

describe("ingestion foundation integration", () => {
  it("normalizes syslog/windows/cloud_audit/edr with tenant and source attribution intact", async () => {
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: createEnabledSourceStore(),
      now: () => "2026-02-26T22:05:00.000Z",
    });

    const normalizedResults = await Promise.all(
      SOURCE_INPUTS.map(async (input, index) => {
        const ingestResponse = await routes.acceptIngest(
          {
            tenantId: "tenant-1",
            sourceType: input.sourceType,
            sourceId: input.sourceId,
            payload: {
              eventId: input.eventId,
              rawOrdinal: index + 1,
            },
            parserVersionHint: "1.2.0",
          },
          async (envelope) =>
            normalizeEnvelope({
              envelope,
              attempt: 1,
              mapToCanonical: () => toCanonicalEvent(envelope),
            }),
        );

        if (!ingestResponse.ok) {
          throw new Error(`expected ingest acceptance for ${input.sourceType}`);
        }
        return ingestResponse.data;
      }),
    );

    expect(normalizedResults).toHaveLength(INGEST_SOURCE_TYPES.length);

    const normalizedEvents = normalizedResults.map((result) => {
      expect(result).toMatchObject({
        ok: true,
        status: "normalized",
      });
      if (!result.ok || result.status !== "normalized") {
        throw new Error("expected normalized result");
      }
      return result.normalizedEvent;
    });

    for (const input of SOURCE_INPUTS) {
      expect(normalizedEvents).toContainEqual(
        expect.objectContaining({
          tenantId: "tenant-1",
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          eventId: input.eventId,
          metadata: expect.objectContaining({
            version: "1.7.0",
          }),
        }),
      );
    }

    const sourceIds = new Set(normalizedEvents.map((event) => String(event.sourceId)));
    const typedSources = new Set(
      normalizedEvents.map((event) => `${event.sourceType}:${event.sourceId}`),
    );
    expect(sourceIds).toEqual(new Set(["syslog-edge-a", "win-host-01", "sensor-001"]));
    expect(typedSources.size).toBe(4);
  });

  it("routes missing canonical fields for all mandatory sources to schema DLQ with explicit reason codes", async () => {
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: createEnabledSourceStore(),
      now: () => "2026-02-26T22:10:00.000Z",
    });

    const dlqResults = await Promise.all(
      SOURCE_INPUTS.map(async (input, index) => {
        const ingestResponse = await routes.acceptIngest(
          {
            tenantId: "tenant-1",
            sourceType: input.sourceType,
            sourceId: input.sourceId,
            payload: {
              eventId: `${input.eventId}-invalid`,
              rawOrdinal: index + 1,
            },
            parserVersionHint: "1.2.1",
          },
          async (envelope) =>
            normalizeEnvelope({
              envelope,
              attempt: 1,
              mapToCanonical: () => ({
                tenantId: envelope.tenantId,
                sourceType: envelope.sourceType,
                sourceId: envelope.sourceId,
                class_uid: 4001,
                category_uid: 4,
                type_uid: 400101,
                time: envelope.receivedAt,
                metadata: {},
              }),
              now: () => "2026-02-26T22:10:05.000Z",
            }),
        );

        if (!ingestResponse.ok) {
          throw new Error(`expected ingest acceptance for ${input.sourceType}`);
        }
        return ingestResponse.data;
      }),
    );

    expect(dlqResults).toHaveLength(INGEST_SOURCE_TYPES.length);
    for (let index = 0; index < dlqResults.length; index += 1) {
      const result = dlqResults[index];
      const sourceType = SOURCE_INPUTS[index].sourceType;
      expect(result).toMatchObject({
        ok: false,
        status: "dlq",
        reasonCode: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
        dlq: {
          segment: "schema",
          reasonCode: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
          rawEnvelope: {
            tenantId: "tenant-1",
            sourceType,
          },
        },
      });
    }
  });

  it("surfaces source-level auto-pause alert via operator route when normalization quality degrades", async () => {
    const sourceQualityMonitor = new SourceQualityMonitor(
      {
        minimumSuccessRate: 0.95,
        rollingWindowMinutes: 10,
        minimumEvents: 5,
      },
      () => new Date("2026-02-26T22:21:00.000Z"),
    );
    const sourceQualityRoutes = registerSourceQualityRoutes({
      monitor: sourceQualityMonitor,
    });
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: createEnabledSourceStore(),
      now: () => "2026-02-26T22:20:00.000Z",
    });

    const inputs = [
      { eventId: "evt-ok-1", mode: "success" },
      { eventId: "evt-ok-2", mode: "success" },
      { eventId: "evt-ok-3", mode: "success" },
      { eventId: "evt-schema-1", mode: "schema" },
      { eventId: "evt-transport-1", mode: "transport" },
    ] as const;

    for (const input of inputs) {
      const ingestResponse = await routes.acceptIngest(
        {
          tenantId: "tenant-1",
          sourceType: "cloud_audit",
          sourceId: "sensor-001",
          payload: {
            eventId: input.eventId,
          },
          parserVersionHint: "1.2.0",
        },
        async (envelope) =>
          normalizeEnvelope({
            envelope,
            attempt: 1,
            sourceQualityMonitor,
            mapToCanonical: () => {
              if (input.mode === "schema") {
                return {
                  class_uid: 4001,
                  category_uid: 4,
                  type_uid: 400101,
                  time: envelope.receivedAt,
                  metadata: {},
                };
              }
              if (input.mode === "transport") {
                const error = new Error("transport timeout") as NormalizationError;
                error.reasonCode = "INGEST_TRANSPORT_TIMEOUT";
                throw error;
              }
              return toCanonicalEvent(envelope);
            },
            now: () => "2026-02-26T22:20:01.000Z",
          }),
      );

      expect(ingestResponse).toMatchObject({
        ok: true,
        status: 202,
      });
    }

    const response = sourceQualityRoutes.getSourceQuality({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "sensor-001",
    });

    expect(response).toMatchObject({
      ok: true,
      status: 200,
      data: {
        snapshot: {
          tenantId: "tenant-1",
          sourceType: "cloud_audit",
          sourceId: "sensor-001",
          totalEvents: 5,
          successfulEvents: 3,
          failedEvents: 2,
          autoPause: true,
          failureMix: {
            schema: 1,
            transport: 1,
          },
        },
        alert: {
          tenantId: "tenant-1",
          sourceType: "cloud_audit",
          sourceId: "sensor-001",
          thresholdBreached: 0.95,
          observedSuccessRate: 0.6,
          totalEvents: 5,
          failedEvents: 2,
          autoPause: true,
          windowMinutes: 10,
          failureMix: {
            schema: 1,
            transport: 1,
          },
          triggeredAt: "2026-02-26T22:21:00.000Z",
        },
      },
    });
  });
});
