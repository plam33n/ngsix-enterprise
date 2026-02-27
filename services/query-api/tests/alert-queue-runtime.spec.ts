import { describe, expect, it } from "vitest";

import { AlertQueueRecord } from "../src/routes/alert-queue";
import { createQueryApiServer } from "../src/server";
import { QueryTenantMembership } from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

function seedQueue(): AlertQueueRecord[] {
  return [
    {
      alert_id: "alert-1",
      tenant_id: "tenant-alpha",
      rule_id: "rule-1",
      rule_version: 1,
      correlation_run_id: "run-1",
      evaluated_at: "2026-02-27T00:09:58.000Z",
      created_at: "2026-02-27T00:09:50.000Z",
      severity: 5,
      status: "new",
      owner_id: null,
      dedupe_count: 2,
    },
    {
      alert_id: "alert-2",
      tenant_id: "tenant-alpha",
      rule_id: "rule-1",
      rule_version: 1,
      correlation_run_id: "run-1",
      evaluated_at: "2026-02-27T00:09:05.000Z",
      created_at: "2026-02-27T00:09:00.000Z",
      severity: 4,
      status: "in_progress",
      owner_id: "analyst-2",
      dedupe_count: 1,
    },
  ];
}

describe("query-api runtime alert queue routes", () => {
  it("executes queue list through runtime request path", async () => {
    const queue = seedQueue();
    const server = createQueryApiServer({
      fetchQueue: ({ tenantId }) => queue.filter((item) => item.tenant_id === tenantId),
      fetchQueueDetail: ({ tenantId, alertId }) =>
        queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId) ?? null,
      claimAlert: ({ tenantId, alertId, ownerId }) => {
        const found = queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId);
        if (!found || found.owner_id !== null) {
          return null;
        }
        found.owner_id = ownerId;
        return found;
      },
      updateAlertStatus: ({ tenantId, alertId, status }) => {
        const found = queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId);
        if (!found) {
          return null;
        }
        found.status = status;
        return found;
      },
    });

    const response = await server.handle({
      method: "GET",
      path: "/alerts/queue",
      memberships: memberships(),
      requestedTenantId: "tenant-alpha",
      query: {
        statuses: ["new", "in_progress"],
        severities: [4, 5],
        now: "2026-02-27T00:10:00.000Z",
      },
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ok: true,
      activeTenantId: "tenant-alpha",
    });
  });

  it("executes claim and status update through runtime request paths", async () => {
    const queue = seedQueue();
    const server = createQueryApiServer({
      fetchQueue: ({ tenantId }) => queue.filter((item) => item.tenant_id === tenantId),
      fetchQueueDetail: ({ tenantId, alertId }) =>
        queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId) ?? null,
      claimAlert: ({ tenantId, alertId, ownerId }) => {
        const found = queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId);
        if (!found || found.owner_id !== null) {
          return null;
        }
        found.owner_id = ownerId;
        return found;
      },
      updateAlertStatus: ({ tenantId, alertId, status }) => {
        const found = queue.find((item) => item.tenant_id === tenantId && item.alert_id === alertId);
        if (!found) {
          return null;
        }
        found.status = status;
        return found;
      },
    });

    const claimed = await server.handle({
      method: "POST",
      path: "/alerts/alert-1/claim",
      memberships: memberships(),
      requestedTenantId: "tenant-alpha",
      body: {
        actorUserId: "analyst-1",
      },
    });

    expect(claimed.status).toBe(200);
    expect(claimed.body).toMatchObject({
      ok: true,
      item: {
        alert_id: "alert-1",
        owner_id: "analyst-1",
      },
    });

    const invalidStatus = await server.handle({
      method: "POST",
      path: "/alerts/alert-1/status",
      memberships: memberships(),
      requestedTenantId: "tenant-alpha",
      body: {
        status: "closed",
      },
    });

    expect(invalidStatus).toEqual({
      status: 400,
      body: {
        ok: false,
        status: 400,
        error: {
          code: "InvalidAlertStatus",
          message: "status must be one of new, in_progress, escalated, resolved, false_positive",
        },
      },
    });
  });
});
