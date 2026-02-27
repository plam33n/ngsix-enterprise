import { describe, expect, it, vi } from "vitest";

import {
  ActiveTenantContextError,
  QueryTenantMembership,
  resolveActiveTenantContext,
} from "../src/tenant-context";
import { handleSearchRequest } from "../src/routes/search";
import { compileSearchQuery } from "../src/search/query-compiler";
import { applyTenantScope, TenantScopeViolationError } from "../src/search/query-scope";
import { resolveTierRoute } from "../src/search/tier-router";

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
    const backendCalls: Array<{
      tenantId: string;
      indexPattern: string;
      tierRoute: unknown;
      body: unknown;
    }> = [];
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        queryText: "failed login",
        timeRange: {
          from: "2026-02-24T00:00:00.000Z",
          to: "2026-02-26T00:00:00.000Z",
        },
      },
      async (request) => {
        backendCalls.push(request);
        return { total: 2, items: [{ tenant_id: "tenant-alpha", "event.id": "evt-1" }] };
      },
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      ok: true,
      tenant_id: "tenant-alpha",
      schema_version: "search.v1",
      page: {
        from: 0,
        size: 25,
      },
    });
    expect(backendCalls).toHaveLength(1);
    expect(backendCalls[0]?.tenantId).toBe("tenant-alpha");
    expect(backendCalls[0]?.indexPattern).toBe("normalized-events-hot");
    expect(backendCalls[0]?.body).toEqual({
      query: {
        bool: {
          must: [
            {
              simple_query_string: {
                query: "failed login",
                fields: ["*"],
                default_operator: "and",
                lenient: true,
              },
            },
          ],
          filter: [
            {
              range: {
                "@timestamp": {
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
      size: 25,
      from: 0,
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
    });
  });

  it("returns tenant-context error and skips backend query when active tenant is missing", async () => {
    const executeSearch = vi.fn().mockResolvedValue({ total: 1 });
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 403,
      body: {
        ok: false,
        schema_version: "search.v1",
        error: {
          code: "TENANT_ACCESS_DENIED",
          message: "active tenant context is required for search queries",
        },
      },
    });
    expect(executeSearch).not.toHaveBeenCalled();
  });
});

describe("compiler behavior", () => {
  it("emits deterministic bool DSL from query text, quick filters, and time range", () => {
    const compiled = compileSearchQuery({
      queryText: "status:failure AND host.name:web-01",
      quickFilters: [
        { field: "severity_id", value: 4 },
        { field: "sourceType", values: ["syslog", "edr"] },
      ],
      timeRange: {
        from: "2026-02-20T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      size: 250,
      from: 0,
      sort: [{ time: "desc" }],
    });

    expect(compiled).toEqual({
      query: {
        bool: {
          must: [
            {
              simple_query_string: {
                query: "status:failure AND host.name:web-01",
                fields: ["*"],
                default_operator: "and",
                lenient: true,
              },
            },
          ],
          filter: [
            { term: { severity_id: 4 } },
            { terms: { sourceType: ["syslog", "edr"] } },
            {
              range: {
                "@timestamp": {
                  gte: "2026-02-20T00:00:00.000Z",
                  lte: "2026-02-26T00:00:00.000Z",
                  format: "strict_date_optional_time",
                },
              },
            },
          ],
        },
      },
      size: 250,
      from: 0,
      sort: [{ time: "desc" }],
    });
  });
});

describe("tier routing", () => {
  const now = new Date("2026-02-26T00:00:00.000Z");

  it("routes a recent query window to hot tier only", () => {
    const route = resolveTierRoute(
      {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      now,
    );

    expect(route).toEqual({
      indexPattern: "normalized-events-hot",
      tiers: ["hot"],
      requestedRange: {
        from: "2026-02-24T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
    });
  });

  it("routes boundary-spanning windows across hot, warm, and cold tiers without gaps", () => {
    const route = resolveTierRoute(
      {
        from: "2025-12-20T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
      now,
    );

    expect(route).toEqual({
      indexPattern: "normalized-events-hot,normalized-events-warm,normalized-events-cold",
      tiers: ["hot", "warm", "cold"],
      requestedRange: {
        from: "2025-12-20T00:00:00.000Z",
        to: "2026-02-26T00:00:00.000Z",
      },
    });
  });
});

describe("boundary handling", () => {
  const now = new Date("2026-02-26T00:00:00.000Z");

  it("includes warm tier at the 7d boundary and cold tier at the 30d boundary", () => {
    const atSevenDays = resolveTierRoute(
      {
        from: "2026-02-19T00:00:00.000Z",
        to: "2026-02-19T00:00:00.000Z",
      },
      now,
    );
    const atThirtyDays = resolveTierRoute(
      {
        from: "2026-01-27T00:00:00.000Z",
        to: "2026-01-27T00:00:00.000Z",
      },
      now,
    );

    expect(atSevenDays.tiers).toEqual(["hot", "warm"]);
    expect(atThirtyDays.tiers).toEqual(["warm", "cold"]);
  });
});
