import { describe, expect, it, vi } from "vitest";

import {
  PivotRouteClient,
  createPivotActionState,
  executeOrderedPivotActions,
  runPivotAction,
} from "../src/features/search/pivot-actions";
import { PivotHistoryEntry, PivotType } from "../src/features/search/pivot-history";

function createClient(
  capturedPivots: PivotType[],
  capturedRanges: Array<{ from: string; to: string }>,
): PivotRouteClient {
  return {
    pivot: vi.fn(async (request) => {
      capturedPivots.push(request.pivot);
      capturedRanges.push({ ...request.timeRange });

      const nextEntry: PivotHistoryEntry = {
        step: request.history.length + 1,
        pivot: request.pivot,
        value: request.value,
        occurredAt: "2026-02-26T00:00:00.000Z",
      };

      const caseContext =
        request.pivot === "case"
          ? request.linkedCaseId
            ? {
                type: "linked-case" as const,
                caseId: request.linkedCaseId,
                panel: "case-details" as const,
              }
            : {
                type: "create-case" as const,
                ctaLabel: "Create case" as const,
                prefill: {
                  entityType: "rule" as const,
                  entityValue: "rule-42",
                },
              }
          : ({ type: "none" as const });

      return {
        ok: true as const,
        activeTenantId: "tenant-alpha",
        history: [...request.history, nextEntry],
        timeRange: request.timeRange,
        nextPivot: null,
        caseContext,
        scopedBody: { query: { bool: { filter: [] } } },
      };
    }),
  };
}

function baseState() {
  return createPivotActionState({
    memberships: [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }],
    requestedTenantId: "tenant-alpha",
    lastUsedTenantId: "tenant-alpha",
    timeRange: {
      from: "2026-02-24T00:00:00.000Z",
      to: "2026-02-26T00:00:00.000Z",
    },
  });
}

describe("search pivot actions", () => {
  it("invokes pivot route in fixed order and preserves time range", async () => {
    const capturedPivots: PivotType[] = [];
    const capturedRanges: Array<{ from: string; to: string }> = [];
    const client = createClient(capturedPivots, capturedRanges);

    const state = await executeOrderedPivotActions(
      baseState(),
      {
        rule: { value: "rule-42" },
        host: { value: "host-1" },
        user: { value: "alice" },
        case: { value: "rule-42", linkedCaseId: "case-77" },
        ip: { value: "10.0.0.9" },
        process: { value: "powershell.exe" },
      },
      client,
    );

    expect(capturedPivots).toEqual(["user", "host", "ip", "process", "rule", "case"]);
    expect(capturedRanges).toEqual([
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
    ]);
    expect(state.history.entries).toHaveLength(6);
    expect(state.history.entries.map((entry) => entry.pivot)).toEqual([
      "user",
      "host",
      "ip",
      "process",
      "rule",
      "case",
    ]);
    expect(state.history.timeRange).toEqual({
      from: "2026-02-24T00:00:00.000Z",
      to: "2026-02-26T00:00:00.000Z",
    });
    expect(state.caseContext).toEqual({
      type: "linked-case",
      caseId: "case-77",
      panel: "case-details",
    });
  });

  it("returns create-case metadata when case pivot has no linked case", async () => {
    const capturedPivots: PivotType[] = [];
    const capturedRanges: Array<{ from: string; to: string }> = [];
    const client = createClient(capturedPivots, capturedRanges);

    const state = await executeOrderedPivotActions(
      baseState(),
      {
        user: { value: "alice" },
        host: { value: "host-1" },
        ip: { value: "10.0.0.9" },
        process: { value: "powershell.exe" },
        rule: { value: "rule-42" },
        case: { value: "rule-42" },
      },
      client,
    );

    expect(state.caseContext).toEqual({
      type: "create-case",
      ctaLabel: "Create case",
      prefill: {
        entityType: "rule",
        entityValue: "rule-42",
      },
    });
  });

  it("rejects out-of-order pivots before client dispatch", async () => {
    const client = {
      pivot: vi.fn(),
    };
    const state = baseState();

    await expect(
      runPivotAction(
        state,
        {
          pivot: "host",
          value: "host-1",
        },
        client,
      ),
    ).rejects.toThrow("expected pivot user, received host");
    expect(client.pivot).not.toHaveBeenCalled();
  });
});
