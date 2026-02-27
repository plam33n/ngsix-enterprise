import { describe, expect, it } from "vitest";

import { createCorrelationRunner } from "../src/runtime/correlation-runner";
import { evaluateEventTimeCorrelation } from "../src/runtime/event-time-engine";
import { InMemoryRuleVersionStore } from "../../rule-service/src/rules/rule-version-store";

describe("event-time correlation patterns", () => {
  it("sequence correlation matches out-of-order arrivals by event time", () => {
    const result = evaluateEventTimeCorrelation(
      [
        {
          eventId: "evt-step-2",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "process_start",
          eventTime: "2026-02-27T10:00:08.000Z",
        },
        {
          eventId: "evt-step-1",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:05.000Z",
        },
        {
          eventId: "evt-noise",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "dns_query",
          eventTime: "2026-02-27T10:00:09.000Z",
        },
      ],
      { globalLatenessMs: 10_000 },
      {
        type: "sequence",
        steps: ["auth_failure", "process_start"],
      },
    );

    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]).toMatchObject({
      patternType: "sequence",
      matchedEventIds: ["evt-step-1", "evt-step-2"],
    });
    expect(result.metrics.acceptedLateCount).toBe(1);
    expect(result.metrics.droppedLateCount).toBe(0);
  });

  it("threshold correlation is deterministic under out-of-order input", () => {
    const result = evaluateEventTimeCorrelation(
      [
        {
          eventId: "evt-3",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:09.000Z",
        },
        {
          eventId: "evt-1",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:05.000Z",
        },
        {
          eventId: "evt-2",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:07.000Z",
        },
      ],
      { globalLatenessMs: 10_000 },
      {
        type: "threshold",
        eventType: "auth_failure",
        count: 3,
        windowMs: 10_000,
      },
    );

    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]).toMatchObject({
      patternType: "threshold",
      matchedEventIds: ["evt-1", "evt-2", "evt-3"],
    });
  });

  it("runner persists deterministic run metadata with watermark and late counters", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    versionStore.createRuleDraft({
      tenantId: "tenant-a",
      ruleId: "rule-threshold",
      definition: {
        correlationPattern: {
          type: "threshold",
          eventType: "auth_failure",
          count: 2,
          windowMs: 5_000,
        },
      },
      createdBy: "det-engineer",
      createdAt: "2026-02-27T10:00:00.000Z",
    });
    versionStore.activateRuleVersion({
      tenantId: "tenant-a",
      id: "rule-threshold",
      version: 1,
      actor: "det-engineer",
      occurredAt: "2026-02-27T10:00:05.000Z",
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    const writes: Record<string, unknown>[] = [];
    const runner = createCorrelationRunner({
      ruleVersionStore: versionStore,
      metadataStore: {
        write(record) {
          writes.push({
            ...record,
            droppedLateEvents: record.droppedLateEvents.map((event) => ({
              event_id: event.eventId,
              late_drop_reason: event.lateDropReason,
            })),
          });
        },
      },
      now: () => "2026-02-27T10:00:30.000Z",
    });

    const executionInput = {
      tenantId: "tenant-a",
      ruleId: "rule-threshold",
      rulePackId: "pack-v1",
      globalLatenessMs: 10_000,
      events: [
        {
          eventId: "evt-new",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:20.000Z",
        },
        {
          eventId: "evt-late-accepted",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:15.000Z",
        },
        {
          eventId: "evt-too-late",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T09:59:59.000Z",
        },
      ],
    };

    const result = await runner.execute(executionInput);
    const secondResult = await runner.execute(executionInput);

    expect(result.matches).toHaveLength(1);
    expect(result.metadata.runId).toBe(secondResult.metadata.runId);
    expect(result.metadata).toMatchObject({
      tenantId: "tenant-a",
      ruleId: "rule-threshold",
      rulePackId: "pack-v1",
      ruleVersion: 1,
      evaluatedAt: "2026-02-27T10:00:30.000Z",
      acceptedLateCount: 1,
      droppedLateCount: 1,
      matchCount: 1,
    });

    expect(writes).toHaveLength(2);
    expect(writes[0]).toEqual({
      ...result.metadata,
      droppedLateEvents: [
        {
          event_id: "evt-too-late",
          late_drop_reason: "beyond_global_watermark",
        },
      ],
    });
    expect(writes[1]).toEqual(writes[0]);
  });
});
