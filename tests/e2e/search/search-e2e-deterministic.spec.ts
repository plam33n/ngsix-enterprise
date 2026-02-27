import { describe, expect, it } from "vitest";

import { SearchExperienceStore } from "../../../apps/web/src/features/search/search-experience-store";
import { handleSearchRequest } from "../../../services/query-api/src/routes/search";
import { executeFixtureSearch, getExpectation } from "../../integration/search/fixture-runtime";

function createFixtureBackedClient() {
  return {
    search: async (input: {
      memberships: Array<{ tenant_id: string; role: string; state: string }>;
      requestedTenantId: string | null;
      lastUsedTenantId: string | null;
      queryText: string;
      quickFilters: Array<{ field: string; value?: string | number | boolean; values?: string[] }>;
      from: number;
      size: number;
      sort: Array<Record<string, "asc" | "desc">>;
    }) => {
      if (input.queryText === "timeout:true") {
        return {
          ok: false as const,
          trace_id: "trace-timeout",
          tenant_id: input.requestedTenantId,
          schema_version: "search.v1",
          error: {
            code: "SEARCH_TIMEOUT",
            message: "search backend request timed out",
          },
        };
      }

      const routeResult = await handleSearchRequest(
        {
          memberships: input.memberships,
          requestedTenantId: input.requestedTenantId,
          lastUsedTenantId: input.lastUsedTenantId,
          queryText: input.queryText,
          quickFilters: input.quickFilters,
          from: input.from,
          size: input.size,
          sort: input.sort,
          timeRange: {
            from: "2026-02-26T00:00:00.000Z",
            to: "2026-02-26T23:59:59.999Z",
          },
        },
        async (request) => executeFixtureSearch({ tenantId: request.tenantId, body: request.body }),
      );
      return routeResult.body;
    },
  };
}

describe("search e2e deterministic acceptance", () => {
  it("proves fixture-backed query correctness and page non-overlap under default sort", async () => {
    const expectation = getExpectation("tenant-alpha-authentication-default-sort");
    const memberships = [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" as const }];
    const pageOne = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
        queryText: expectation.query,
        timeRange: {
          from: "2026-02-26T00:00:00.000Z",
          to: "2026-02-26T23:59:59.999Z",
        },
        from: 0,
        size: 2,
      },
      async (request) => executeFixtureSearch({ tenantId: request.tenantId, body: request.body }),
    );
    const pageTwo = await handleSearchRequest(
      {
        memberships,
        requestedTenantId: "tenant-alpha",
        queryText: expectation.query,
        timeRange: {
          from: "2026-02-26T00:00:00.000Z",
          to: "2026-02-26T23:59:59.999Z",
        },
        from: 2,
        size: 2,
      },
      async (request) => executeFixtureSearch({ tenantId: request.tenantId, body: request.body }),
    );

    if (!pageOne.body.ok || !pageTwo.body.ok) {
      throw new Error("expected successful deterministic fixture search pages");
    }

    const firstPageIds = pageOne.body.items.map((item) => (item.event as { id: string }).id);
    expect(firstPageIds).toEqual(expectation.page_1_event_ids);
    const secondPageIds = pageTwo.body.items.map((item) => (item.event as { id: string }).id);
    expect(secondPageIds).toEqual(expectation.page_2_event_ids);

    const firstSet = new Set(firstPageIds);
    const overlap = secondPageIds.filter((id) => firstSet.has(id));
    expect(overlap).toEqual([]);
  });

  it("renders deterministic timeout retry state and tenant-denial hard block", async () => {
    const store = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }],
      apiClient: createFixtureBackedClient(),
    });

    store.setQueryDraft("timeout:true");
    await store.executeSearch("button");
    expect(store.getSnapshot().errorState).toEqual({
      code: "SEARCH_TIMEOUT",
      severity: "warning",
      title: "Search request timed out",
      retryable: true,
    });

    store.setQueryDraft("event.category:authentication");
    store.setFilters({ tenant_id: "tenant-bravo" });
    await store.executeSearch("button");
    expect(store.getSnapshot().errorState).toEqual({
      code: "TENANT_ACCESS_DENIED",
      severity: "error",
      title: "Tenant access denied",
      retryable: false,
      hardBlock: true,
    });
    expect(store.getSnapshot().items).toEqual([]);
  });
});
