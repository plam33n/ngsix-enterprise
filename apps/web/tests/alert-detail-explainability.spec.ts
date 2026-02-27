import { describe, expect, it } from "vitest";

import {
  AlertDetailPayload,
  buildAlertDetailViewModel,
  createAlertDetailState,
  getEvidenceDeepLink,
  toggleEvidenceCard,
} from "../src/features/alerts/alert-detail";

function buildPayload(): AlertDetailPayload {
  return {
    alert_id: "alert-100",
    tenant_id: "tenant-alpha",
    rule_id: "rule-7",
    severity: 3,
    created_at: "2026-02-27T00:10:03.000Z",
    metadata: {
      rule_pack: "pack-default",
      rule_version: 3,
      correlation_run_id: "run-77",
      evaluated_at: "2026-02-27T00:10:00.000Z",
    },
    explain: {
      summary: "Step 1: Failed auth -> Step 2: Process launch",
      matched_conditions: [
        {
          field: "event.category",
          operator: "equals",
          expected: "authentication",
          actual: "authentication",
        },
      ],
      sequence_steps: [
        {
          step: 1,
          description: "Failed auth",
          matched_event_ids: ["evt-1"],
        },
        {
          step: 2,
          description: "Process launch",
          matched_event_ids: ["evt-2"],
        },
      ],
    },
    evidence: {
      default_view: "compact",
      items: [
        {
          event_id: "evt-1",
          timestamp: "2026-02-27T00:09:59.000Z",
          entity: {
            type: "user",
            id: "alice@example.com",
            label: "alice@example.com",
          },
          summary: "Failed authentication",
          deep_link: "/search?tenantId=tenant-alpha&eventIds=evt-1",
          compact: {
            title: "Failed authentication",
            highlights: ["entity:alice@example.com"],
          },
          expanded: {
            event: {
              id: "evt-1",
              timestamp: "2026-02-27T00:09:59.000Z",
              entity: {
                type: "user",
                id: "alice@example.com",
              },
            },
            context: {
              summary: "Failed authentication",
            },
            details: {
              source: "vpn",
            },
          },
        },
      ],
    },
  };
}

describe("alert detail explainability view", () => {
  it("renders rule metadata, sequence summary, and matched conditions", () => {
    const view = buildAlertDetailViewModel(createAlertDetailState(buildPayload()));

    expect(view.metadata).toEqual({
      rule_pack: "pack-default",
      rule_version: 3,
      correlation_run_id: "run-77",
      evaluated_at: "2026-02-27T00:10:00.000Z",
    });
    expect(view.sequenceSummary).toBe("Step 1: Failed auth -> Step 2: Process launch");
    expect(view.matchedConditions).toEqual([
      {
        field: "event.category",
        operator: "equals",
        expected: "authentication",
        actual: "authentication",
      },
    ]);
    expect(view.sequenceSteps.map((step) => step.step)).toEqual([1, 2]);
  });

  it("defaults evidence cards to compact and supports deterministic expand/collapse", () => {
    const baseState = createAlertDetailState(buildPayload());
    const compactView = buildAlertDetailViewModel(baseState);
    expect(compactView.evidenceDefaultView).toBe("compact");
    expect(compactView.evidenceCards[0].expanded).toBe(false);

    const expandedState = toggleEvidenceCard(baseState, "evt-1");
    const expandedView = buildAlertDetailViewModel(expandedState);
    expect(expandedView.evidenceCards[0].expanded).toBe(true);
    expect(expandedView.evidenceCards[0].expandedDetails).toEqual({ source: "vpn" });

    const collapsedState = toggleEvidenceCard(expandedState, "evt-1");
    const collapsedView = buildAlertDetailViewModel(collapsedState);
    expect(collapsedView.evidenceCards[0].expanded).toBe(false);
  });

  it("exposes tenant-scoped evidence deep-link actions", () => {
    const state = createAlertDetailState(buildPayload());
    expect(getEvidenceDeepLink(state, "evt-1")).toBe(
      "/search?tenantId=tenant-alpha&eventIds=evt-1",
    );
    expect(getEvidenceDeepLink(state, "missing")).toBeNull();
  });
});
