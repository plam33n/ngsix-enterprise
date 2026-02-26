import { describe, expect, it } from "vitest";

import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";
import { routeToDlq } from "../src/dlq-router";
import { classifyRetryDecision } from "../src/retry-policy";

const ENVELOPE: SourceAttributedRawEnvelope = {
  tenantId: "tenant-1",
  sourceType: "syslog",
  sourceId: "edge-a",
  receivedAt: "2026-02-26T23:10:00.000Z",
  rawPayload: { message: "raw-event-2" },
};

describe("dlq routing and retry policy", () => {
  it("keeps DLQ segmentation fixed to parse/schema/enrichment/transport", () => {
    expect(
      routeToDlq({
        envelope: ENVELOPE,
        reasonCode: "INGEST_PARSE_INVALID_PAYLOAD",
        attempt: 1,
      }).segment,
    ).toBe("parse");

    expect(
      routeToDlq({
        envelope: ENVELOPE,
        reasonCode: "INGEST_SCHEMA_TYPE_MISMATCH",
        attempt: 1,
      }).segment,
    ).toBe("schema");

    expect(
      routeToDlq({
        envelope: ENVELOPE,
        reasonCode: "INGEST_ENRICHMENT_TIMEOUT",
        attempt: 2,
      }).segment,
    ).toBe("enrichment");

    expect(
      routeToDlq({
        envelope: ENVELOPE,
        reasonCode: "INGEST_TRANSPORT_TIMEOUT",
        attempt: 2,
      }).segment,
    ).toBe("transport");
  });

  it("uses exponential retry backoff for transient failures before maxAttempts", () => {
    const decision = classifyRetryDecision({
      attempt: 3,
      reasonCode: "INGEST_ENRICHMENT_TIMEOUT",
      category: "enrichment",
    });

    expect(decision).toMatchObject({
      action: "retry",
      maxAttempts: 5,
      nextAttempt: 4,
      backoffMs: 4000,
      poison: false,
      manualRecoveryOnly: false,
    });
  });

  it("marks attempt 5 as poison and forces manual-only recovery", () => {
    const decision = classifyRetryDecision({
      attempt: 5,
      reasonCode: "INGEST_TRANSPORT_DELIVERY_FAILED",
      category: "transport",
    });

    expect(decision).toMatchObject({
      action: "dlq",
      maxAttempts: 5,
      nextAttempt: 5,
      poison: true,
      manualRecoveryOnly: true,
    });
  });

  it("routes parse/schema failures directly to manual DLQ recovery", () => {
    const parseDecision = classifyRetryDecision({
      attempt: 1,
      reasonCode: "INGEST_PARSE_UNSUPPORTED_FORMAT",
      category: "parse",
    });
    const schemaDecision = classifyRetryDecision({
      attempt: 1,
      reasonCode: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
      category: "schema",
    });

    expect(parseDecision).toMatchObject({
      action: "dlq",
      poison: false,
      manualRecoveryOnly: true,
    });
    expect(schemaDecision).toMatchObject({
      action: "dlq",
      poison: false,
      manualRecoveryOnly: true,
    });
  });
});
