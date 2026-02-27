import { describe, expect, it } from "vitest";

import { evaluateEventTimeOrder } from "../src/runtime/event-time-engine";

describe("late event watermark policy", () => {
  it("accepts out-of-order events within the global lateness window", () => {
    const result = evaluateEventTimeOrder(
      [
        {
          eventId: "evt-1",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:10.000Z",
        },
        {
          eventId: "evt-3",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "process_start",
          eventTime: "2026-02-27T10:00:20.000Z",
        },
        {
          eventId: "evt-2",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:12.000Z",
        },
      ],
      { globalLatenessMs: 10_000 },
    );

    expect(result.metrics.acceptedLateCount).toBe(1);
    expect(result.metrics.droppedLateCount).toBe(0);
    expect(result.acceptedLateEvents.map((event) => event.eventId)).toEqual(["evt-2"]);
    expect(result.orderedAcceptedEvents.map((event) => event.eventId)).toEqual(["evt-1", "evt-2", "evt-3"]);
  });

  it("drops events beyond watermark with deterministic reason metadata", () => {
    const result = evaluateEventTimeOrder(
      [
        {
          eventId: "evt-3",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "process_start",
          eventTime: "2026-02-27T10:00:20.000Z",
        },
        {
          eventId: "evt-too-late",
          tenantId: "tenant-a",
          entityKey: "host-1",
          eventType: "auth_failure",
          eventTime: "2026-02-27T10:00:05.000Z",
        },
      ],
      { globalLatenessMs: 10_000 },
    );

    expect(result.metrics.acceptedLateCount).toBe(0);
    expect(result.metrics.droppedLateCount).toBe(1);
    expect(result.droppedLateEvents).toMatchObject([
      {
        eventId: "evt-too-late",
        lateDropReason: "beyond_global_watermark",
      },
    ]);
  });
});
