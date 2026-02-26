import { describe, expect, it, vi } from "vitest";

import { QueryTenantMembership } from "../src/tenant-context";
import { handlePivotRequest } from "../src/routes/pivots";
import { PivotHistoryEntry, PivotType } from "../src/search/pivot-resolver";

function memberships(): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role: "analyst", state: "active" },
    { tenant_id: "tenant-bravo", role: "auditor", state: "suspended" },
  ];
}

function baseTimeRange() {
  return {
    from: "2026-02-24T00:00:00.000Z",
    to: "2026-02-26T00:00:00.000Z",
  };
}

function orderedHistory(pivots: PivotType[]): PivotHistoryEntry[] {
  return pivots.map((pivot, index) => ({
    step: index + 1,
    pivot,
    value: `${pivot}-value`,
    occurredAt: "2026-02-26T00:00:00.000Z",
  }));
}

describe("pivot route", () => {
  it("enforces deterministic pivot ordering", async () => {
    const executePivot = vi.fn().mockResolvedValue({ total: 0 });

    const result = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "host",
        value: "host-01",
        timeRange: baseTimeRange(),
      },
      executePivot,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "PivotOrderInvalid",
        message: "expected pivot user at step 1, received host",
      },
    });
    expect(executePivot).not.toHaveBeenCalled();
  });

  it("replaces search with pivot filter while preserving time range and tenant scope", async () => {
    const executePivot = vi.fn().mockResolvedValue({ hits: 2 });

    const result = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "user",
        value: "alice@example.com",
        timeRange: baseTimeRange(),
      },
      executePivot,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected route error: ${result.error.code}`);
    }

    expect(result.timeRange).toEqual(baseTimeRange());
    expect(result.routing.requestedRange).toEqual(baseTimeRange());
    expect(result.history).toHaveLength(1);
    expect(result.history[0]).toMatchObject({
      step: 1,
      pivot: "user",
      value: "alice@example.com",
    });
    expect(result.nextPivot).toBe("host");
    expect(result.scopedBody).toEqual({
      query: {
        bool: {
          must: [{ match_all: {} }],
          filter: [
            { term: { "user.id": "alice@example.com" } },
            {
              range: {
                time: {
                  gte: "2026-02-24T00:00:00.000Z",
                  lte: "2026-02-26T00:00:00.000Z",
                  format: "strict_date_optional_time",
                },
              },
            },
            { term: { tenantId: "tenant-alpha" } },
          ],
        },
      },
    });
    expect(executePivot).toHaveBeenCalledTimes(1);
    expect(executePivot.mock.calls[0]?.[0]).toMatchObject({
      tenantId: "tenant-alpha",
      indexPattern: "normalized-events-hot",
    });
  });

  it("appends history entries in-order across successive pivots", async () => {
    const first = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "user",
        value: "alice@example.com",
        timeRange: baseTimeRange(),
      },
      async () => ({ hits: 1 }),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      throw new Error(`unexpected route error: ${first.error.code}`);
    }

    const second = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "host",
        value: "workstation-19",
        timeRange: baseTimeRange(),
        history: first.history,
      },
      async () => ({ hits: 1 }),
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      throw new Error(`unexpected route error: ${second.error.code}`);
    }

    expect(second.history.map((entry) => entry.pivot)).toEqual(["user", "host"]);
    expect(second.history.map((entry) => entry.step)).toEqual([1, 2]);
    expect(second.nextPivot).toBe("ip");
  });

  it("returns linked-case context when case pivot has linked case metadata", async () => {
    const result = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "case",
        value: "rule-7",
        linkedCaseId: "case-77",
        timeRange: baseTimeRange(),
        history: orderedHistory(["user", "host", "ip", "process", "rule"]),
      },
      async () => ({ hits: 1 }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected route error: ${result.error.code}`);
    }

    expect(result.caseContext).toEqual({
      type: "linked-case",
      caseId: "case-77",
      panel: "case-details",
    });
    expect(result.nextPivot).toBeNull();
    expect(result.scopedBody).toEqual({
      query: {
        bool: {
          must: [{ match_all: {} }],
          filter: [
            { term: { "case.id": "case-77" } },
            {
              range: {
                time: {
                  gte: "2026-02-24T00:00:00.000Z",
                  lte: "2026-02-26T00:00:00.000Z",
                  format: "strict_date_optional_time",
                },
              },
            },
            { term: { tenantId: "tenant-alpha" } },
          ],
        },
      },
    });
  });

  it("returns create-case CTA metadata when no linked case exists", async () => {
    const result = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        pivot: "case",
        value: "rule-7",
        timeRange: baseTimeRange(),
        history: orderedHistory(["user", "host", "ip", "process", "rule"]),
      },
      async () => ({ hits: 1 }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected route error: ${result.error.code}`);
    }

    expect(result.caseContext).toEqual({
      type: "create-case",
      ctaLabel: "Create case",
      prefill: {
        entityType: "rule",
        entityValue: "rule-value",
      },
    });
    expect(result.scopedBody).toEqual({
      query: {
        bool: {
          must: [{ match_all: {} }],
          filter: [
            {
              range: {
                time: {
                  gte: "2026-02-24T00:00:00.000Z",
                  lte: "2026-02-26T00:00:00.000Z",
                  format: "strict_date_optional_time",
                },
              },
            },
            { term: { tenantId: "tenant-alpha" } },
          ],
        },
      },
    });
  });

  it("returns tenant-context errors before executing backend query", async () => {
    const executePivot = vi.fn().mockResolvedValue({ hits: 1 });
    const result = await handlePivotRequest(
      {
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
        pivot: "user",
        value: "alice@example.com",
        timeRange: baseTimeRange(),
      },
      executePivot,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for pivot queries",
      },
    });
    expect(executePivot).not.toHaveBeenCalled();
  });
});
