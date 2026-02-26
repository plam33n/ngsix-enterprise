import { describe, expect, it } from "vitest";

import {
  AuditWriter,
  InMemoryAuditEventStore,
  InvalidAuditActionError,
} from "../src/audit-writer";
import { AuditEventCategory } from "../src/audit-event-schema";

function buildAuditInput(category: AuditEventCategory, overrides: Partial<{ tenantId: string | null }> = {}) {
  return {
    category,
    action: "updated",
    occurredAt: "2026-02-26T20:40:00.000Z",
    actor: {
      userId: "user-1",
      role: "tenant_admin",
      tenantId: overrides.tenantId ?? "tenant-1",
      ipAddress: "10.0.0.11",
      userAgent: "vitest",
    },
    scope: {
      tenantId: overrides.tenantId ?? "tenant-1",
      resourceType: category === "authentication" ? "authentication" : "role",
      resourceId: "resource-1",
      platformWide: (overrides.tenantId ?? "tenant-1") === null,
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