import { describe, expect, it, vi } from "vitest";

import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";
import { normalizeEnvelope, NormalizationError } from "../src/normalizer";

const ENVELOPE: SourceAttributedRawEnvelope = {
  tenantId: "tenant-1",
  sourceType: "syslog",
  sourceId: "edge-a",
  receivedAt: "2026-02-26T23:00:00.000Z",
  rawPayload: { message: "raw-event-1" },
  parserVersionHint: "1.2.0",
};

describe("strict normalization", () => {
  it("routes missing canonical required fields to schema DLQ and preserves raw envelope", async () => {
    const recordOutcome = vi.fn();
    const result = await normalizeEnvelope({
      envelope: ENVELOPE,
      attempt: 1,
      sourceQualityMonitor: { recordOutcome },
      mapToCanonical: () => ({
        class_uid: 1,
        category_uid: 1,
        type_uid: 1001,
        time: "2026-02-26T23:00:00.000Z",
        metadata: {},
      }),
      now: () => "2026-02-26T23:00:01.000Z",
    });

    expect(recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "edge-a",
        success: false,
        failureCategory: "schema",
        timestamp: "2026-02-26T23:00:00.000Z",
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      status: "dlq",
      reasonCode: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
      dlq: {
        segment: "schema",
        reasonCode: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
        recoveryMode: "manual",
        rawEnvelope: {
          tenantId: "tenant-1",
          sourceType: "syslog",
          sourceId: "edge-a",
        },
      },
    });
  });

  it("schedules retry with exponential backoff for transient transport failures", async () => {
    const recordOutcome = vi.fn();
    const result = await normalizeEnvelope({
      envelope: ENVELOPE,
      attempt: 1,
      sourceQualityMonitor: { recordOutcome },
      mapToCanonical: () => {
        const error = new Error("transport timeout") as NormalizationError;
        error.reasonCode = "INGEST_TRANSPORT_TIMEOUT";
        throw error;
      },
    });

    expect(recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "edge-a",
        success: false,
        failureCategory: "transport",
        timestamp: "2026-02-26T23:00:00.000Z",
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      status: "retry",
      reasonCode: "INGEST_TRANSPORT_TIMEOUT",
      retry: {
        action: "retry",
        maxAttempts: 5,
        nextAttempt: 2,
        backoffMs: 1000,
        poison: false,
      },
    });
  });

  it("returns normalized events only when required canonical fields are present", async () => {
    const recordOutcome = vi.fn();
    const result = await normalizeEnvelope({
      envelope: ENVELOPE,
      attempt: 1,
      sourceQualityMonitor: { recordOutcome },
      mapToCanonical: () => ({
        class_uid: 1,
        category_uid: 1,
        type_uid: 1001,
        time: "2026-02-26T23:00:00.000Z",
        metadata: {
          version: "1.7.0",
        },
      }),
    });

    expect(recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "edge-a",
        success: true,
        timestamp: "2026-02-26T23:00:00.000Z",
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      status: "normalized",
      normalizedEvent: {
        metadata: {
          version: "1.7.0",
        },
      },
    });
  });
});
