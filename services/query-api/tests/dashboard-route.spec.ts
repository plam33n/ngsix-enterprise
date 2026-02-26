import { describe, expect, it, vi } from "vitest";

import { QueryTenantMembership } from "../src/tenant-context";
import { DashboardExecutionInput, handleDashboardRequest } from "../src/routes/dashboards";

function membershipsForRole(role: QueryTenantMembership["role"]): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role, state: "active" },
    { tenant_id: "tenant-archived", role: "analyst", state: "archived" },
  ];
}

function assertTenantScopedWidgetQueries(input: DashboardExecutionInput, tenantId: string): void {
  for (const widget of input.widgets) {
    expect(widget.body.query).toEqual(
      expect.objectContaining({
        bool: expect.objectContaining({
          filter: expect.arrayContaining([{ term: { tenantId } }]),
        }),
      }),
    );
  }
}

describe("dashboard route persona mapping", () => {
  it("maps analyst role to analyst persona widgets", async () => {
    const executeWidgets = vi.fn(async (input: DashboardExecutionInput) => {
      assertTenantScopedWidgetQueries(input, "tenant-alpha");
      return input.widgets.map((widget) => ({
        widgetId: widget.id,
        payload: { rows: [{ widget: widget.id }] },
      }));
    });

    const result = await handleDashboardRequest(
      {
        memberships: membershipsForRole("analyst"),
        requestedTenantId: "tenant-alpha",
      },
      executeWidgets,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`expected dashboard success, got ${result.status}`);
    }

    expect(result.persona).toEqual({
      active: "analyst",
      available: ["analyst"],
      fallbackApplied: false,
    });
    expect(result.widgets.map((widget) => widget.id)).toEqual([
      "alert-queue",
      "recent-events",
      "pivot-usage",
    ]);
  });

  it("allows lead persona request for auditor role and keeps deterministic fallback", async () => {
    const executeWidgets = vi.fn(async (input: DashboardExecutionInput) => {
      assertTenantScopedWidgetQueries(input, "tenant-alpha");
      return input.widgets.map((widget) => ({
        widgetId: widget.id,
        payload: { points: 3 },
      }));
    });

    const explicitLead = await handleDashboardRequest(
      {
        memberships: membershipsForRole("auditor"),
        requestedTenantId: "tenant-alpha",
        requestedPersona: "lead",
      },
      executeWidgets,
    );
    const deniedManager = await handleDashboardRequest(
      {
        memberships: membershipsForRole("auditor"),
        requestedTenantId: "tenant-alpha",
        requestedPersona: "manager",
      },
      executeWidgets,
    );

    if (!explicitLead.ok || !deniedManager.ok) {
      throw new Error("expected successful persona responses for auditor role");
    }

    expect(explicitLead.persona).toEqual({
      active: "lead",
      available: ["lead", "analyst"],
      fallbackApplied: false,
    });
    expect(deniedManager.persona).toEqual({
      active: "lead",
      available: ["lead", "analyst"],
      fallbackApplied: true,
    });
  });
});

describe("dashboard route unauthorized role handling", () => {
  it("returns role-not-supported and skips execution when membership role is unknown", async () => {
    const executeWidgets = vi.fn(async () => []);
    const result = await handleDashboardRequest(
      {
        memberships: [
          {
            tenant_id: "tenant-alpha",
            role: "external_contractor" as QueryTenantMembership["role"],
            state: "active",
          },
        ],
        requestedTenantId: "tenant-alpha",
      },
      executeWidgets,
    );

    expect(result).toEqual({
      ok: false,
      status: 403,
      error: {
        code: "RoleNotSupported",
        message: 'dashboard role "external_contractor" is not supported',
      },
    });
    expect(executeWidgets).not.toHaveBeenCalled();
  });
});

describe("dashboard route tenant isolation", () => {
  it("enforces tenant scope independently per request across tenants", async () => {
    const observed: DashboardExecutionInput[] = [];
    const executeWidgets = vi.fn(async (input: DashboardExecutionInput) => {
      observed.push(input);
      return input.widgets.map((widget) => ({
        widgetId: widget.id,
        payload: {
          tenantId: input.tenantId,
          widgetId: widget.id,
        },
      }));
    });

    const tenantAlphaResult = await handleDashboardRequest(
      {
        memberships: [
          { tenant_id: "tenant-alpha", role: "tenant_admin", state: "active" },
          { tenant_id: "tenant-bravo", role: "tenant_admin", state: "active" },
        ],
        requestedTenantId: "tenant-alpha",
        requestedPersona: "manager",
      },
      executeWidgets,
    );
    const tenantBravoResult = await handleDashboardRequest(
      {
        memberships: [
          { tenant_id: "tenant-alpha", role: "tenant_admin", state: "active" },
          { tenant_id: "tenant-bravo", role: "tenant_admin", state: "active" },
        ],
        requestedTenantId: "tenant-bravo",
        requestedPersona: "manager",
      },
      executeWidgets,
    );

    expect(tenantAlphaResult.ok).toBe(true);
    expect(tenantBravoResult.ok).toBe(true);
    expect(observed).toHaveLength(2);
    assertTenantScopedWidgetQueries(observed[0], "tenant-alpha");
    assertTenantScopedWidgetQueries(observed[1], "tenant-bravo");

    if (!tenantAlphaResult.ok || !tenantBravoResult.ok) {
      throw new Error("expected both tenant dashboard requests to succeed");
    }

    for (const widget of tenantAlphaResult.widgets) {
      expect(widget.payload).toEqual(expect.objectContaining({ tenantId: "tenant-alpha" }));
    }
    for (const widget of tenantBravoResult.widgets) {
      expect(widget.payload).toEqual(expect.objectContaining({ tenantId: "tenant-bravo" }));
    }
  });
});
