import { describe, expect, it } from "vitest";

import { registerAuthRoutes } from "../../authn-adapter/src/routes/auth";
import { InMemoryAuditEventStore, createAuditWriter } from "../src/audit-writer";
import { registerAuditExportRoutes } from "../src/routes/audit-export";
import { OpenSearchAuditEventStore, OpenSearchClient } from "../src/stores/opensearch-audit-event-store";
import { InMemoryTenantControlStore, MembershipService } from "../../tenant-control/src/membership-service";
import { registerTenantControlRoutes } from "../../tenant-control/src/routes/tenants";
import { registerRuleRoutes } from "../../rule-service/src/routes/rules";

function createOpenSearchClientStub(): OpenSearchClient {
  const eventsById = new Map<string, Record<string, unknown>>();

  return {
    index(request) {
      eventsById.set(request.id, structuredClone(request.document) as Record<string, unknown>);
      return { result: "created" };
    },

    search() {
      return {
        hits: {
          hits: [...eventsById.values()].map((event) => ({
            _source: structuredClone(event),
          })),
        },
      };
    },
  };
}

describe("audit producer integration", () => {
  it("persists auth + tenant/role + rule mutation events and exports by scope", async () => {
    const store = new OpenSearchAuditEventStore(createOpenSearchClientStub());
    const auditWriter = createAuditWriter({ store });
    const exportRoutes = registerAuditExportRoutes({
      readEvents: () => store.list(),
    });

    const authRoutes = registerAuthRoutes({
      auditWriter,
      now: () => "2026-02-26T21:30:00.000Z",
    });

    const membershipService = new MembershipService(new InMemoryTenantControlStore());
    const tenantRoutes = registerTenantControlRoutes(membershipService, {
      auditWriter,
      now: () => "2026-02-26T21:31:00.000Z",
    });

    const ruleRoutes = registerRuleRoutes({
      resolveTenantState: () => "active",
      auditWriter,
      now: () => "2026-02-26T21:32:00.000Z",
    });

    const platformAdmin = {
      userId: "platform-admin",
      role: "platform_admin" as const,
      tenantId: null,
    };

    const tenantAdmin = {
      userId: "tenant-admin",
      role: "tenant_admin" as const,
      tenantId: "tenant-alpha",
    };

    const authResponse = authRoutes.login({
      actor: tenantAdmin,
      requestId: "auth-tenant-login-1",
      strategy: "password",
      success: true,
    });
    expect(authResponse.status).toBe(200);

    authRoutes.login({
      actor: platformAdmin,
      requestId: "auth-platform-login-1",
      strategy: "token",
      success: true,
    });

    const createdTenant = tenantRoutes.createTenant({
      actor: platformAdmin,
      body: {
        displayName: "Tenant Alpha",
      },
    });
    if ("error" in createdTenant) {
      throw new Error(`unexpected tenant create failure: ${createdTenant.error.code}`);
    }

    const tenantId = createdTenant.body.tenant.tenant_id;

    const assignedRole = tenantRoutes.assignTenantRole({
      actor: platformAdmin,
      tenantId,
      body: {
        userId: "user-analyst-1",
        role: "analyst",
      },
    });
    if ("error" in assignedRole) {
      throw new Error(`unexpected role assign failure: ${assignedRole.error.code}`);
    }

    const ruleResult = await ruleRoutes.mutateRule(
      {
        tenantId,
        ruleId: "rule-001",
        changes: {
          enabled: true,
        },
      },
      async () => ({
        updated: true,
      }),
    );
    if (!ruleResult.ok) {
      throw new Error(`unexpected rule mutation failure: ${ruleResult.error.code}`);
    }

    const persistedEvents = store.list();
    const categories = persistedEvents.map((event) => event.category);
    expect(categories).toContain("authentication");
    expect(categories).toContain("tenant_configuration");
    expect(categories).toContain("role_configuration");
    expect(categories).toContain("rule_configuration");

    expect(persistedEvents.some((event) => event.scope.resourceType === "rule")).toBe(true);
    expect(persistedEvents.some((event) => event.scope.tenantId === tenantId)).toBe(true);
    expect(persistedEvents.some((event) => event.scope.platformWide)).toBe(true);

    const tenantExport = exportRoutes.exportAuditRecords({
      actor: {
        userId: "tenant-admin-export",
        role: "tenant_admin",
        tenantId,
      },
      format: "jsonl",
    });
    expect(tenantExport.status).toBe(200);
    const tenantRecords = tenantExport.body
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { scope: { tenantId: string | null } });
    expect(tenantRecords.length).toBeGreaterThan(0);
    expect(tenantRecords.every((record) => record.scope.tenantId === tenantId)).toBe(true);

    const platformExport = exportRoutes.exportAuditRecords({
      actor: {
        userId: "platform-admin-export",
        role: "platform_admin",
        tenantId: null,
      },
      format: "csv",
      platformWide: true,
    });
    expect(platformExport.status).toBe(200);
    expect(platformExport.recordCount).toBe(1);
    expect(platformExport.body).toContain("authentication");
  });

  it("supports producer wiring with in-memory fallback writer when OpenSearch is absent", () => {
    const writer = createAuditWriter({ store: new InMemoryAuditEventStore() });
    const authRoutes = registerAuthRoutes({ auditWriter: writer });

    const response = authRoutes.logout({
      actor: {
        userId: "tenant-admin-2",
        role: "tenant_admin",
        tenantId: "tenant-fallback",
      },
      requestId: "auth-logout-1",
    });

    expect(response.status).toBe(200);
    expect(writer.list()).toHaveLength(1);
    expect(writer.list()[0]?.category).toBe("authentication");
  });
});
