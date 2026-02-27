import { describe, expect, it } from "vitest";

import {
  InMemorySearchStateStorage,
  SearchExperienceStore,
} from "../../../apps/web/src/features/search/search-experience-store";

function memberships() {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

function successClient() {
  return {
    search: async () => ({
      ok: true as const,
      trace_id: "trace-1",
      tenant_id: "tenant-alpha",
      schema_version: "search.v1",
      page: { from: 0, size: 25, total: 0 },
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
      items: [],
    }),
  };
}

describe("web search tenant+user state restore and deterministic error mapping", () => {
  it("persists and restores search state by tenant+user key", () => {
    const storage = new InMemorySearchStateStorage();

    const first = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: memberships(),
      apiClient: successClient(),
      storage,
    });
    first.setQueryDraft("event.category:authentication");
    first.setFilters({ severity: "high" });
    first.setPageSize(50);
    first.setPage(2);

    const restored = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: memberships(),
      apiClient: successClient(),
      storage,
    });
    expect(restored.getSnapshot()).toMatchObject({
      queryDraft: "event.category:authentication",
      filters: { severity: "high" },
      page: {
        from: 50,
        size: 50,
      },
    });

    const differentScope = new SearchExperienceStore({
      tenantId: "tenant-bravo",
      userId: "user-a",
      memberships: [{ tenant_id: "tenant-bravo", role: "analyst", state: "active" }],
      apiClient: successClient(),
      storage,
    });
    expect(differentScope.getSnapshot().queryDraft).toBe("");
  });

  it("maps deterministic API error codes into stable UI error states", async () => {
    const createStoreForCode = (code: string) =>
      new SearchExperienceStore({
        tenantId: "tenant-alpha",
        userId: "user-a",
        memberships: memberships(),
        apiClient: {
          search: async () => ({
            ok: false as const,
            trace_id: "trace-error",
            tenant_id: "tenant-alpha",
            schema_version: "search.v1",
            error: {
              code,
              message: code,
            },
          }),
        },
      });

    const backendUnavailable = createStoreForCode("SEARCH_BACKEND_UNAVAILABLE");
    await backendUnavailable.executeSearch("button");
    expect(backendUnavailable.getSnapshot().errorState).toEqual({
      code: "SEARCH_BACKEND_UNAVAILABLE",
      severity: "warning",
      title: "Search backend unavailable",
      retryable: true,
    });

    const timeout = createStoreForCode("SEARCH_TIMEOUT");
    await timeout.executeSearch("button");
    expect(timeout.getSnapshot().errorState).toEqual({
      code: "SEARCH_TIMEOUT",
      severity: "warning",
      title: "Search request timed out",
      retryable: true,
    });

    const invalid = createStoreForCode("SEARCH_QUERY_INVALID");
    await invalid.executeSearch("button");
    expect(invalid.getSnapshot().errorState).toEqual({
      code: "SEARCH_QUERY_INVALID",
      severity: "error",
      title: "Invalid search query",
      retryable: false,
    });

    const denied = createStoreForCode("TENANT_ACCESS_DENIED");
    await denied.executeSearch("button");
    expect(denied.getSnapshot().errorState).toEqual({
      code: "TENANT_ACCESS_DENIED",
      severity: "error",
      title: "Tenant access denied",
      retryable: false,
      hardBlock: true,
    });
  });
});
