import { describe, expect, it, vi } from "vitest";

import {
  ActiveTenantContextError,
  QueryTenantMembership,
  resolveActiveTenantContext,
} from "../src/tenant-context";
import { handleSearchRequest } from "../src/routes/search";
import { applyTenantScope, TenantScopeViolationError } from "../src/search/query-scope";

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

  it("rejects missing tenant context when no active tenant is provided", () => {
    expect(() =>
      resolveActiveTenantContext({
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "TENANT_CONTEXT_REQUIRED",
      }),
    );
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

describe("tenant filter enforcement", () => {
  it("injects a mandatory server-side tenant filter into each query", () => {
    const scoped = applyTenantScope(
      {
        query: {
          bool: {
            must: [{ match: { message: "failed login" } }],
          },
        },
      },
      "tenant-alpha",
    );

    expect(scoped.query).toEqual({
      bool: {
        must: [{ match: { message: "failed login" } }],
        filter: [{ term: { tenantId: "tenant-alpha" } }],
      },
    });
  });

  it("rejects crafted payloads that include multiple tenant IDs", () => {
    expect(() =>
      applyTenantScope(
        {
          query: {
            bool: {
              filter: [{ terms: { tenant_id: ["tenant-alpha", "tenant-bravo"] } }],
            },
          },
        },
        "tenant-alpha",
      ),
    ).toThrow(TenantScopeViolationError);
  });

  it("rejects crafted payloads that include an unauthorized tenantId value", () => {
    expect(() =>
      applyTenantScope(
        {
          query: {
            bool: {
              filter: [{ term: { tenantId: "tenant-bravo" } }],
            },
          },
        },
        "tenant-alpha",
      ),
    ).toThrow(TenantScopeViolationError);
  });

  it("rejects wildcard tenant selectors from crafted payloads", () => {
    expect(() =>
      applyTenantScope(
        {
          query: {
            bool: {
              filter: [{ wildcard: { tenant_id: "tenant-*" } }],
            },
          },
        },
        "tenant-alpha",
      ),
    ).toThrow(/wildcard/);
  });

  it("routes search execution through server-applied tenant scope", async () => {
    const backendCalls: Array<{ tenantId: string; body: unknown }> = [];
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        body: {
          query: {
            match_all: {},
          },
        },
      },
      async (request) => {
        backendCalls.push(request);
        return { total: 2 };
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`expected successful result, got ${result.status}`);
    }

    expect(result.activeTenantId).toBe("tenant-alpha");
    expect(backendCalls).toHaveLength(1);
    expect(backendCalls[0]?.tenantId).toBe("tenant-alpha");
    expect(backendCalls[0]?.body).toEqual({
      query: {
        bool: {
          must: [{ match_all: {} }],
          filter: [{ term: { tenantId: "tenant-alpha" } }],
        },
      },
    });
  });

  it("returns tenant-context error and skips backend query when active tenant is missing", async () => {
    const executeSearch = vi.fn().mockResolvedValue({ total: 1 });
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
        body: {
          query: {
            match_all: {},
          },
        },
      },
      executeSearch,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for search queries",
      },
    });
    expect(executeSearch).not.toHaveBeenCalled();
  });
});
