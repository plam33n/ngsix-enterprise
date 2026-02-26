import { describe, expect, it } from "vitest";

import {
  ActiveTenantContextError,
  QueryTenantMembership,
  resolveActiveTenantContext,
} from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role: "analyst", state: "active" },
    { tenant_id: "tenant-bravo", role: "auditor", state: "suspended" },
    { tenant_id: "tenant-legacy", role: "analyst", state: "archived" },
  ];
}

describe("active tenant resolution", () => {
  it("uses an explicitly requested tenant when membership is authorized", () => {
    const resolved = resolveActiveTenantContext({
      memberships: memberships(),
      requestedTenantId: "tenant-alpha",
      lastUsedTenantId: "tenant-bravo",
    });

    expect(resolved).toEqual({
      tenant_id: "tenant-alpha",
      role: "analyst",
      source: "requested",
    });
  });

  it("falls back to last-used tenant when request omits tenant context", () => {
    const resolved = resolveActiveTenantContext({
      memberships: memberships(),
      requestedTenantId: null,
      lastUsedTenantId: "tenant-bravo",
    });

    expect(resolved).toEqual({
      tenant_id: "tenant-bravo",
      role: "auditor",
      source: "last_used",
    });
  });

  it("rejects unauthorized tenant selection attempts", () => {
    expect(() =>
      resolveActiveTenantContext({
        memberships: memberships(),
        requestedTenantId: "tenant-rogue",
        lastUsedTenantId: "tenant-alpha",
      }),
    ).toThrow(ActiveTenantContextError);

    expect(() =>
      resolveActiveTenantContext({
        memberships: memberships(),
        requestedTenantId: "tenant-legacy",
      }),
    ).toThrow(/archived/);
  });
});
