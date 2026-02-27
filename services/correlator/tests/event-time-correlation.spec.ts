import { describe, expect, it } from "vitest";

import { evaluateEventTimeCorrelation } from "../src/runtime/event-time-engine";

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
});
