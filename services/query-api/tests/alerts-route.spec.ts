import { describe, expect, it } from "vitest";

import {
  buildAlertDetailContract,
  buildEvidenceDeepLink,
  mapAlertEvidence,
} from "../src/alerts/alert-evidence";
import {
  AlertStatus,
  PersistedCorrelationAlertRecord,
  handleAlertDetailRequest,
  handleAlertListRequest,
  handleAlertStatusUpdateRequest,
} from "../src/routes/alerts";
import { QueryTenantMembership } from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role: "analyst", state: "active" },
    { tenant_id: "tenant-bravo", role: "analyst", state: "suspended" },
  ];
}

function sampleAlert(): PersistedCorrelationAlertRecord {
  return {
    alert_id: "alert-100",
    tenant_id: "tenant-alpha",
    rule_id: "rule-7",
    rule_pack: "pack-default",
    rule_version: 3,
    correlation_run_id: "run-77",
    evaluated_at: "2026-02-27T00:10:00.000Z",
    created_at: "2026-02-27T00:10:03.000Z",
    severity: 3,
    explain: {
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
          description: "Repeated failed authentication events detected",
          matched_event_ids: ["evt-1", "evt-2"],
        },
      ],
    },
    evidence_events: [
      {
        event_id: "evt-1",
        timestamp: "2026-02-27T00:09:59.000Z",
        entity: {
          type: "user",
          id: "alice@example.com",
          label: "alice@example.com",
        },
        summary: "Failed authentication",
        details: {
          source: "vpn",
        },
      },
      {
        event_id: "evt-2",
        timestamp: "2026-02-27T00:10:01.000Z",
        entity: {
          type: "host",
          id: "ws-7",
        },
        summary: "Process launch after failed auth",
        details: {
          process_name: "powershell.exe",
        },
      },
    ],
  };
}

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

describe("alerts routes", () => {
  it("returns alert list contracts with explainability metadata and evidence count", async () => {
    const result = await handleAlertListRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        limit: 10,
      },
      async () => ({
        items: [sampleAlert()],
        nextCursor: "cursor-2",
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected route error: ${result.error.code}`);
    }

    expect(result.activeTenantId).toBe("tenant-alpha");
    expect(result.nextCursor).toBe("cursor-2");
    expect(result.items).toEqual([
      {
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
        explain_summary: "Step 1: Repeated failed authentication events detected",
        evidence_count: 2,
      },
    ]);
  });

  it("returns alert detail with compact evidence and tenant-scoped deep links", async () => {
    const result = await handleAlertDetailRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-100",
      },
      async () => sampleAlert(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected route error: ${result.error.code}`);
    }

    expect(result.item.metadata).toEqual({
      rule_pack: "pack-default",
      rule_version: 3,
      correlation_run_id: "run-77",
      evaluated_at: "2026-02-27T00:10:00.000Z",
    });
    expect(result.item.explain.sequence_steps[0]).toEqual({
      step: 1,
      description: "Repeated failed authentication events detected",
      matched_event_ids: ["evt-1", "evt-2"],
    });
    expect(result.item.evidence.default_view).toBe("compact");
    expect(result.item.evidence.items[0].deep_link).toContain("tenantId=tenant-alpha");
    expect(result.item.evidence.items[0].deep_link).toContain("eventIds=evt-1");
  });

  it("returns deterministic tenant-context and tenant-scope errors", async () => {
    const missingContext = await handleAlertListRequest(
      {
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
      },
      async () => ({
        items: [sampleAlert()],
        nextCursor: null,
      }),
    );
    expect(missingContext).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for alert requests",
      },
    });

    const crossTenant = await handleAlertDetailRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-100",
      },
      async () => ({
        ...sampleAlert(),
        tenant_id: "tenant-bravo",
      }),
    );
    expect(crossTenant).toEqual({
      ok: false,
      status: 403,
      error: {
        code: "TenantAccessDenied",
        message: "alert alert-100 is outside active tenant scope",
      },
    });
  });

  it("enforces fixed status enum and conflict-safe detail status updates", async () => {
    const invalidStatus = await handleAlertStatusUpdateRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-100",
        status: "closed",
      },
      async () => sampleAlert(),
      async () => sampleAlert(),
    );
    expect(invalidStatus).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "InvalidAlertStatus",
        message: "status must be one of new, in_progress, escalated, resolved, false_positive",
      },
    });

    const updated = await handleAlertStatusUpdateRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-100",
        status: "resolved",
      },
      async () => sampleAlert(),
      async (input) => ({
        ...sampleAlert(),
        status: input.status as AlertStatus,
      }),
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) {
      throw new Error(`unexpected update error: ${updated.error.code}`);
    }
    expect(updated.item).toEqual({
      alert_id: "alert-100",
      status: "resolved",
    });

    const conflict = await handleAlertStatusUpdateRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-100",
        status: "escalated",
      },
      async () => sampleAlert(),
      async () => null,
    );
    expect(conflict).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "AlertStatusConflict",
        message: "alert alert-100 status update conflicted with another write",
      },
    });
  });
});
