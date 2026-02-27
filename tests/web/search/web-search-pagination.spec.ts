import { describe, expect, it, vi } from "vitest";

import { SearchExperienceStore } from "../../../apps/web/src/features/search/search-experience-store";

function memberships() {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

describe("web search execute + pagination semantics", () => {
  it("requires explicit execute trigger (Search button or Enter) before API call", async () => {
    const search = vi.fn().mockResolvedValue({
      ok: true as const,
      trace_id: "trace-search",
      tenant_id: "tenant-alpha",
      schema_version: "search.v1",
      page: { from: 0, size: 25, total: 1 },
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
      items: [{ tenant_id: "tenant-alpha", "event.id": "evt-1" }],
    });
    const store = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: memberships(),
      apiClient: { search },
    });

    store.setQueryDraft("event.id:evt-1");
    store.setFilters({ severity: "high" });
    expect(search).not.toHaveBeenCalled();

    await store.executeSearch("button");
    await store.executeSearch("enter");

    expect(search).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().lastExecutedBy).toBe("enter");
  });

  it("resets page to 1 when query/filter/sort changes and keeps from/size contract", async () => {
    const search = vi.fn().mockResolvedValue({
      ok: true as const,
      trace_id: "trace-search",
      tenant_id: "tenant-alpha",
      schema_version: "search.v1",
      page: { from: 50, size: 25, total: 100 },
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
      items: [],
    });
    const store = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: memberships(),
      apiClient: { search },
    });

    store.setPageSize(25);
    store.setPage(3);
    expect(store.getSnapshot().page.from).toBe(50);

    store.setFilters({ host: "edge-1" });
    expect(store.getSnapshot().page.from).toBe(0);
    store.setPage(2);
    expect(store.getSnapshot().page.from).toBe(25);

    store.setQueryDraft("host.name:edge-1");
    expect(store.getSnapshot().page.from).toBe(0);
    store.setPage(2);
    store.setSort([{ "event.id": "asc" }]);
    expect(store.getSnapshot().page.from).toBe(0);

    await store.executeSearch("button");
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 0,
        size: 25,
        sort: [{ "event.id": "asc" }],
      }),
    );
  });

  it("supports page sizes 25/50/100 and computes from offsets deterministically", () => {
    const store = new SearchExperienceStore({
      tenantId: "tenant-alpha",
      userId: "user-a",
      memberships: memberships(),
      apiClient: {
        search: async () => ({
          ok: true as const,
          trace_id: "trace-search",
          tenant_id: "tenant-alpha",
          schema_version: "search.v1",
          page: { from: 0, size: 25, total: 0 },
          sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
          items: [],
        }),
      },
    });

    store.setPageSize(50);
    store.setPage(2);
    expect(store.getSnapshot().page).toMatchObject({ from: 50, size: 50 });

    store.setPageSize(100);
    store.setPage(3);
    expect(store.getSnapshot().page).toMatchObject({ from: 200, size: 100 });
  });
});
