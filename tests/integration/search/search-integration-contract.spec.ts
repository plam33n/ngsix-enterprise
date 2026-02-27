import { describe, expect, it } from "vitest";

import { handleSearchRequest } from "../../../services/query-api/src/routes/search";
import { executeFixtureSearch } from "./fixture-runtime";

const memberships = [
  { tenant_id: "tenant-alpha", role: "analyst", state: "active" as const },
  { tenant_id: "tenant-bravo", role: "analyst", state: "active" as const },
];

describe("search integration contract", () => {
  it("returns fixed success envelope with required fields and strict nullability", async () => {
    const result = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
        queryText: "event.category:authentication",
        timeRange: {
          from: "2026-02-26T00:00:00.000Z",
          to: "2026-02-26T23:59:59.999Z",
        },
      },
      async (input) => executeFixtureSearch({ tenantId: input.tenantId, body: input.body }),
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      ok: true,
      schema_version: "search.v1",
      tenant_id: "tenant-alpha",
      page: {
        from: 0,
        size: 25,
        total: 4,
      },
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
    });

    if (!result.body.ok) {
      throw new Error("expected successful envelope");
    }
    expect(result.body.items.length).toBeGreaterThan(0);
    for (const item of result.body.items) {
      expect(typeof item.tenant_id).toBe("string");
      expect(typeof item["@timestamp"]).toBe("string");
      expect(typeof (item.event as { id: string }).id).toBe("string");
      expect(typeof (item.event as { category: string }).category).toBe("string");
      expect((item.host as { name: string | null }).name === null || typeof (item.host as { name: string | null }).name === "string").toBe(true);
      expect((item.user as { name: string | null }).name === null || typeof (item.user as { name: string | null }).name === "string").toBe(true);
    }
  });

  it("maps deterministic error envelopes for invalid query, backend unavailable, timeout, and tenant denial", async () => {
    const invalidQuery = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
        queryText: "event.category:\"authentication",
      },
      async (input) => executeFixtureSearch({ tenantId: input.tenantId, body: input.body }),
    );
    const backendUnavailable = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
      },
      async () => {
        throw new Error("ECONNREFUSED opensearch");
      },
    );
    const timeout = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
      },
      async () => {
        throw Object.assign(new Error("search timeout"), { code: "TIMEOUT" });
      },
    );
    const tenantDenied = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
        quickFilters: [{ field: "tenant_id", value: "tenant-bravo" }],
      },
      async (input) => executeFixtureSearch({ tenantId: input.tenantId, body: input.body }),
    );

    expect(invalidQuery).toMatchObject({
      status: 400,
      body: { ok: false, error: { code: "SEARCH_QUERY_INVALID" } },
    });
    expect(backendUnavailable).toMatchObject({
      status: 503,
      body: { ok: false, error: { code: "SEARCH_BACKEND_UNAVAILABLE" } },
    });
    expect(timeout).toMatchObject({
      status: 504,
      body: { ok: false, error: { code: "SEARCH_TIMEOUT" } },
    });
    expect(tenantDenied).toMatchObject({
      status: 403,
      body: { ok: false, error: { code: "TENANT_ACCESS_DENIED" } },
    });
  });
});
