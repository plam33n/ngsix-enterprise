import { describe, expect, it } from "vitest";

import {
  AuditWriter,
  InMemoryAuditEventStore,
  InvalidAuditActionError,
} from "../src/audit-writer";
import { AuditEventCategory } from "../src/audit-event-schema";
import {
  AuditExportAuthorizationError,
  registerAuditExportRoutes,
} from "../src/routes/audit-export";

function buildAuditInput(category: AuditEventCategory, overrides: Partial<{ tenantId: string | null }> = {}) {
  const hasTenantOverride = Object.prototype.hasOwnProperty.call(overrides, "tenantId");
  const tenantId = hasTenantOverride ? (overrides.tenantId ?? null) : "tenant-1";

  return {
    category,
    action: "updated",
    occurredAt: "2026-02-26T20:40:00.000Z",
    actor: {
      userId: "user-1",
      role: tenantId === null ? "platform_admin" : "tenant_admin",
      tenantId,
      ipAddress: "10.0.0.11",
      userAgent: "vitest",
    },
    scope: {
      tenantId,
      resourceType: category === "authentication" ? "authentication" : "role",
      resourceId: "resource-1",
      platformWide: tenantId === null,
    },
    evidence: {
      requestId: "req-1",
      correlationId: "corr-1",
      reason: "coverage",
      before: { value: "before" },
      after: { value: "after" },
    },
  };
}

function buildExportFixture() {
  const store = new InMemoryAuditEventStore();
  const writer = new AuditWriter(store);

  writer.write(
    buildAuditInput("authentication", {
      tenantId: "tenant-1",
    }),
  );

  writer.write(
    buildAuditInput("tenant_configuration", {
      tenantId: "tenant-1",
    }),
  );

  writer.write(
    buildAuditInput("role_configuration", {
      tenantId: "tenant-2",
    }),
  );

  writer.write(
    buildAuditInput("rule_configuration", {
      tenantId: null,
    }),
  );

  return registerAuditExportRoutes({
    readEvents: () => writer.list(),
  });
}

describe("append-only writer", () => {
  it("accepts authentication and tenant/user/role/rule configuration categories", () => {
    const categories: AuditEventCategory[] = [
      "authentication",
      "tenant_configuration",
      "user_configuration",
      "role_configuration",
      "rule_configuration",
    ];

    const store = new InMemoryAuditEventStore();
    const writer = new AuditWriter(store);

    for (const category of categories) {
      writer.write(buildAuditInput(category));
    }

    expect(writer.list()).toHaveLength(categories.length);
  });

  it("produces deterministic IDs and preserves append-only behavior", () => {
    const store = new InMemoryAuditEventStore();
    const writer = new AuditWriter(store);
    const input = buildAuditInput("role_configuration");

    const first = writer.write(input);
    const second = writer.write(input);

    expect(first.eventId).toBe(second.eventId);
    expect(writer.list()).toHaveLength(2);
    expect((store as unknown as { update?: unknown }).update).toBeUndefined();
    expect((store as unknown as { delete?: unknown }).delete).toBeUndefined();
  });

  it("rejects empty audit actions", () => {
    const store = new InMemoryAuditEventStore();
    const writer = new AuditWriter(store);

    expect(() =>
      writer.write({
        ...buildAuditInput("tenant_configuration"),
        action: "   ",
      }),
    ).toThrow(InvalidAuditActionError);
  });
});

describe("registerAuditExportRoutes", () => {
  it("allows tenant admin to export only their tenant records in JSONL", () => {
    const routes = buildExportFixture();

    const response = routes.exportAuditRecords({
      actor: {
        userId: "tenant-admin-1",
        role: "tenant_admin",
        tenantId: "tenant-1",
      },
      format: "jsonl",
    });

    expect(response.status).toBe(200);
    expect(response.contentType).toBe("application/x-ndjson");
    const records = response.body
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { scope: { tenantId: string | null } });

    expect(records).toHaveLength(2);
    expect(records.every((record) => record.scope.tenantId === "tenant-1")).toBe(true);
  });

  it("denies tenant admin and auditor from cross-tenant or platform-wide exports", () => {
    const routes = buildExportFixture();

    expect(() =>
      routes.exportAuditRecords({
        actor: {
          userId: "tenant-admin-1",
          role: "tenant_admin",
          tenantId: "tenant-1",
        },
        format: "csv",
        tenantId: "tenant-2",
      }),
    ).toThrow(AuditExportAuthorizationError);

    expect(() =>
      routes.exportAuditRecords({
        actor: {
          userId: "auditor-1",
          role: "auditor",
          tenantId: "tenant-1",
        },
        format: "jsonl",
        platformWide: true,
      }),
    ).toThrow(AuditExportAuthorizationError);
  });

  it("allows platform admin tenant-scoped and platform-wide exports in CSV", () => {
    const routes = buildExportFixture();

    const tenantScoped = routes.exportAuditRecords({
      actor: {
        userId: "platform-admin-1",
        role: "platform_admin",
        tenantId: null,
      },
      format: "csv",
      tenantId: "tenant-2",
    });

    expect(tenantScoped.status).toBe(200);
    expect(tenantScoped.recordCount).toBe(1);
    expect(tenantScoped.body).toContain("scope_tenant_id");
    expect(tenantScoped.body).toContain("tenant-2");

    const platformWide = routes.exportAuditRecords({
      actor: {
        userId: "platform-admin-1",
        role: "platform_admin",
        tenantId: null,
      },
      format: "csv",
      platformWide: true,
    });

    expect(platformWide.status).toBe(200);
    expect(platformWide.recordCount).toBe(1);
    expect(platformWide.body.split("\n")).toHaveLength(2);
    expect(platformWide.body).toContain("rule_configuration");
  });
});
