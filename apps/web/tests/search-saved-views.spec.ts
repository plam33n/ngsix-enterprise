import { describe, expect, it } from "vitest";

import { SearchStateStore } from "../src/features/search/search-state";
import { ActiveTenantStore } from "../src/state/active-tenant-store";

function createTenantStore(activeTenantId: string): ActiveTenantStore {
  return new ActiveTenantStore(
    [
      { tenant_id: "tenant-alpha", display_name: "Alpha Security" },
      { tenant_id: "tenant-bravo", display_name: "Bravo SOC" },
    ],
    activeTenantId,
    activeTenantId,
  );
}

describe("search saved views", () => {
  it("restores query, filters, columns, sort, density, and relative time range exactly", () => {
    const tenantStore = createTenantStore("tenant-alpha");
    const searchState = new SearchStateStore(tenantStore);
    searchState.setQuery("event.kind:alert");
    searchState.setFilters({
      severity: "high",
      sourceType: ["edr", "cloud_audit"],
    });
    searchState.setColumns(["time", "event.kind", "user.name"]);
    searchState.setSort([{ field: "severity_id", direction: "asc" }]);
    searchState.setDensity("comfortable");
    searchState.setTimeRange({ amount: 72, unit: "hours" });

    const saved = searchState.saveView("Escalations", "user-a");

    searchState.setQuery("event.kind:state");
    searchState.setFilters({ severity: "low" });
    searchState.setColumns(["time"]);
    searchState.setSort([{ field: "time", direction: "desc" }]);
    searchState.setDensity("compact");
    searchState.setTimeRange({ amount: 2, unit: "hours" });

    searchState.applySavedView(saved);
    const snapshot = searchState.getSnapshot();

    expect(snapshot.query).toBe("event.kind:alert");
    expect(snapshot.filters).toEqual({
      severity: "high",
      sourceType: ["edr", "cloud_audit"],
    });
    expect(snapshot.columns).toEqual(["time", "event.kind", "user.name"]);
    expect(snapshot.sort).toEqual([{ field: "severity_id", direction: "asc" }]);
    expect(snapshot.density).toBe("comfortable");
    expect(snapshot.timeRange).toEqual({ amount: 72, unit: "hours" });
    expect(snapshot.filterChips).toEqual(["severity:high", "sourceType:edr|cloud_audit"]);
  });

  it("keeps compact as default density and preserves right-panel context while applying saved view", () => {
    const tenantStore = createTenantStore("tenant-alpha");
    const searchState = new SearchStateStore(tenantStore);

    expect(searchState.getSnapshot().density).toBe("compact");
    searchState.setRightPanel({
      eventId: "evt-123",
      tab: "timeline",
    });

    const saved = searchState.saveView("Timeline", "user-a");
    searchState.setDensity("comfortable");
    searchState.setRightPanel({
      eventId: "evt-777",
      tab: "related",
    });

    searchState.applySavedView(saved);
    const snapshot = searchState.getSnapshot();

    expect(snapshot.density).toBe("compact");
    expect(snapshot.rightPanel).toEqual({
      eventId: "evt-777",
      tab: "related",
    });
  });

  it("enforces active-tenant scope when loading saved views", () => {
    const tenantStore = createTenantStore("tenant-alpha");
    const searchState = new SearchStateStore(tenantStore);
    const saved = searchState.saveView("Alpha View", "user-a");

    tenantStore.setActiveTenant("tenant-bravo");
    expect(() => searchState.applySavedView(saved)).toThrow(
      /does not match active tenant/,
    );
  });
});
