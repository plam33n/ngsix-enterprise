import { describe, expect, it } from "vitest";

import {
  DEFAULT_SEARCH_COLUMNS,
  buildSearchTableRows,
} from "../../../apps/web/src/components/search/search-table-model";
import { createSearchEmptyStateModel } from "../../../apps/web/src/components/search/search-empty-state";
import { SearchExperienceStore } from "../../../apps/web/src/features/search/search-experience-store";

function memberships() {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

function createStore() {
  return new SearchExperienceStore({
    tenantId: "tenant-alpha",
    userId: "user-a",
    memberships: memberships(),
    apiClient: {
      search: async () => ({
        ok: true as const,
        trace_id: "trace-1",
        tenant_id: "tenant-alpha",
        schema_version: "search.v1",
        page: { from: 0, size: 25, total: 0 },
        sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
        items: [],
      }),
    },
  });
}

describe("web search ui model", () => {
  it("starts with mandatory default columns and supports add/reorder", () => {
    const store = createStore();
    store.addColumn("process.name");
    store.reorderColumns([
      "event.id",
      "@timestamp",
      "tenant_id",
      "event.category",
      "host.name",
      "user.name",
      "source.ip",
      "rule.id",
      "process.name",
    ]);

    const snapshot = store.getSnapshot();
    for (const column of DEFAULT_SEARCH_COLUMNS.map((entry) => entry.key)) {
      expect(snapshot.columns).toContain(column);
    }
    expect(snapshot.columns).toEqual([
      "event.id",
      "@timestamp",
      "tenant_id",
      "event.category",
      "host.name",
      "user.name",
      "source.ip",
      "rule.id",
      "process.name",
    ]);
  });

  it("builds deterministic empty-state troubleshooting with reset-filters action", () => {
    const emptyBase = createSearchEmptyStateModel({ hasQuery: false, hasFilters: false });
    const emptyFiltered = createSearchEmptyStateModel({ hasQuery: true, hasFilters: true });

    expect(emptyBase.resetActionLabel).toBe("Reset filters");
    expect(emptyBase.troubleshooting).toHaveLength(2);
    expect(emptyFiltered.title).toContain("No events match");
    expect(emptyFiltered.resetActionLabel).toBe("Reset filters");
  });

  it("renders table rows by selected column order and toggles detail panel", async () => {
    const rows = buildSearchTableRows(
      ["event.id", "host.name", "user.name"],
      [
        {
          event: { id: "evt-1" },
          host: { name: "host-1" },
          user: { name: "alice" },
        },
      ],
    );
    expect(rows).toEqual([
      {
        "event.id": "evt-1",
        "host.name": "host-1",
        "user.name": "alice",
      },
    ]);

    const store = createStore();
    store.openDetailPanel("evt-1");
    expect(store.getSnapshot().detailPanel.eventId).toBe("evt-1");
    store.closeDetailPanel();
    expect(store.getSnapshot().detailPanel.eventId).toBeNull();

    await store.executeSearch("button");
    expect(store.getSnapshot().emptyState?.resetActionLabel).toBe("Reset filters");
  });
});
