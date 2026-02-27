import { describe, expect, it } from "vitest";

import {
  buildAlertDetailContract,
  buildEvidenceDeepLink,
  mapAlertEvidence,
} from "../src/alerts/alert-evidence";

describe("alerts explainability and evidence contracts", () => {
  it("builds explain payload with required metadata and deterministic sequence summary", () => {
    const payload = buildAlertDetailContract({
      metadata: {
        rule_pack: "pack-default",
        rule_version: 4,
        correlation_run_id: "run-44",
        evaluated_at: "2026-02-27T00:10:00.000Z",
      },
      matchedConditions: [
        {
          field: "event.category",
          operator: "equals",
          expected: "authentication",
          actual: "authentication",
        },
      ],
      sequenceSteps: [
        {
          step: 2,
          description: "Process launch follows failed auth",
          matched_event_ids: ["evt-2"],
        },
        {
          step: 1,
          description: "Failed authentication detected",
          matched_event_ids: ["evt-1"],
        },
      ],
      evidenceEvents: [],
      tenantId: "tenant-alpha",
    });

    expect(payload.metadata).toEqual({
      rule_pack: "pack-default",
      rule_version: 4,
      correlation_run_id: "run-44",
      evaluated_at: "2026-02-27T00:10:00.000Z",
    });
    expect(payload.explain.summary).toBe(
      "Step 1: Failed authentication detected -> Step 2: Process launch follows failed auth",
    );
    expect(payload.explain.sequence_steps.map((step) => step.step)).toEqual([1, 2]);
  });

  it("builds tenant-safe deep-link query for evidence pivots", () => {
    const link = buildEvidenceDeepLink({
      tenantId: "tenant-alpha",
      eventIds: ["evt-3", "evt-1"],
      timeRange: {
        from: "2026-02-26T00:00:00.000Z",
        to: "2026-02-27T00:00:00.000Z",
      },
    });

    expect(link).toBe(
      "/search?tenantId=tenant-alpha&eventIds=evt-1%2Cevt-3&from=2026-02-26T00%3A00%3A00.000Z&to=2026-02-27T00%3A00%3A00.000Z",
    );
  });

  it("maps evidence payload to compact-first cards with deterministic expanded shape", () => {
    const evidence = mapAlertEvidence(
      "tenant-alpha",
      [
        {
          event_id: "evt-99",
          timestamp: "2026-02-27T00:08:00.000Z",
          entity: {
            type: "host",
            id: "host-7",
          },
          summary: "Suspicious process created after failed sign-in",
          details: {
            process_name: "powershell.exe",
            user: "alice",
          },
        },
      ],
      {
        from: "2026-02-26T23:00:00.000Z",
        to: "2026-02-27T01:00:00.000Z",
      },
    );

    expect(evidence.default_view).toBe("compact");
    expect(evidence.items).toHaveLength(1);
    expect(evidence.items[0]).toEqual({
      event_id: "evt-99",
      timestamp: "2026-02-27T00:08:00.000Z",
      entity: {
        type: "host",
        id: "host-7",
        label: "host:host-7",
      },
      summary: "Suspicious process created after failed sign-in",
      deep_link:
        "/search?tenantId=tenant-alpha&eventIds=evt-99&from=2026-02-26T23%3A00%3A00.000Z&to=2026-02-27T01%3A00%3A00.000Z",
      compact: {
        title: "Suspicious process created after failed sign-in",
        highlights: ["entity:host:host-7", "time:2026-02-27T00:08:00.000Z"],
      },
      expanded: {
        event: {
          id: "evt-99",
          timestamp: "2026-02-27T00:08:00.000Z",
          entity: {
            type: "host",
            id: "host-7",
          },
        },
        context: {
          summary: "Suspicious process created after failed sign-in",
        },
        details: {
          process_name: "powershell.exe",
          user: "alice",
        },
      },
    });
  });
});
