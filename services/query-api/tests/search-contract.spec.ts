import { describe, expect, it, vi } from "vitest";

import { handleSearchRequest } from "../src/routes/search";
import { QueryTenantMembership } from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

describe("search response contract", () => {
  it("returns schema-versioned deterministic success envelope", async () => {
    const executeSearch = vi.fn().mockResolvedValue({
      total: 2,
      items: [
        {
          tenant_id: "tenant-alpha",
          "@timestamp": "2026-02-26T00:00:00.000Z",
          "event.id": "evt-1",
          "event.category": "authentication",
        },
      ],
    });

    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        traceId: "trace-search-1",
        queryText: "event.category:authentication",
        from: 0,
        size: 25,
      },
      executeSearch,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        ok: true,
        trace_id: "trace-search-1",
        tenant_id: "tenant-alpha",
        schema_version: "search.v1",
        page: {
          from: 0,
          size: 25,
          total: 2,
        },
        sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
        items: [
          {
            tenant_id: "tenant-alpha",
            "@timestamp": "2026-02-26T00:00:00.000Z",
            "event.id": "evt-1",
            "event.category": "authentication",
          },
        ],
      },
    });
  });

  it("maps malformed query syntax to SEARCH_QUERY_INVALID with parse position details", async () => {
    const executeSearch = vi.fn();
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        queryText: "event.category:\"auth",
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 400,
      body: {
        ok: false,
        schema_version: "search.v1",
        error: {
          code: "SEARCH_QUERY_INVALID",
          details: {
            reason: "UNTERMINATED_QUOTE",
          },
        },
      },
    });
    expect(executeSearch).not.toHaveBeenCalled();
  });

  it("maps timeout and unavailable runtime failures to deterministic error codes", async () => {
    const timeoutResult = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
      },
      async () => {
        throw Object.assign(new Error("request timeout"), { code: "TIMEOUT" });
      },
    );
    const unavailableResult = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
      },
      async () => {
        throw new Error("ECONNREFUSED opensearch");
      },
    );

    expect(timeoutResult).toMatchObject({
      status: 504,
      body: {
        ok: false,
        error: {
          code: "SEARCH_TIMEOUT",
        },
      },
    });
    expect(unavailableResult).toMatchObject({
      status: 503,
      body: {
        ok: false,
        error: {
          code: "SEARCH_BACKEND_UNAVAILABLE",
        },
      },
    });
  });
});
