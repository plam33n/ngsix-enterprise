import { describe, expect, it } from "vitest";

import {
  getTenantSwitcherModel,
  setActiveTenant,
} from "../src/components/header/TenantSwitcher";
import {
  ActiveTenantStore,
  EMPTY_INVESTIGATION_CONTEXT,
} from "../src/state/active-tenant-store";

function createStore(): ActiveTenantStore {
  return new ActiveTenantStore(
    [
      { tenant_id: "tenant-alpha", display_name: "Alpha Security" },
      { tenant_id: "tenant-bravo", display_name: "Bravo SOC" },
    ],
    "tenant-alpha",
    "tenant-alpha",
  );
}

describe("TenantSwitcher reset behavior", () => {
  it("lists authorized tenants with explicit one-tenant-at-a-time selection", () => {
    const store = createStore();
    const switcherModel = getTenantSwitcherModel(store);

    expect(switcherModel.options).toEqual([
      { tenantId: "tenant-alpha", label: "Alpha Security", selected: true },
      { tenantId: "tenant-bravo", label: "Bravo SOC", selected: false },
    ]);
  });

  it("persists last-used tenant and hard-resets investigation context on switch", () => {
    const store = createStore();
    store.primeInvestigationContext({
      queryText: "event.outcome:failure",
      filters: { severity: "high", source: "edr" },
      selectedEntities: ["host-42"],
      cachedResultIds: ["result-1", "result-2"],
    });

    setActiveTenant(store, "tenant-bravo");
    const snapshot = store.getSnapshot();

    expect(snapshot.activeTenantId).toBe("tenant-bravo");
    expect(snapshot.lastUsedTenantId).toBe("tenant-bravo");
    expect(snapshot.contextVersion).toBe(1);
    expect(snapshot.investigation).toEqual(EMPTY_INVESTIGATION_CONTEXT);
  });

  it("resets stale context before the next query dispatch executes", () => {
    const store = createStore();
    store.primeInvestigationContext({
      queryText: "stale query",
      filters: { severity: "critical" },
      selectedEntities: ["user-1"],
      cachedResultIds: ["cached-old"],
    });

    setActiveTenant(store, "tenant-bravo");
    let dispatchedContextVersion = -1;

    store.dispatchQuery("event.dataset:auth", (request) => {
      dispatchedContextVersion = request.contextVersion;
      return { ok: true };
    });

    const events = store.getEvents();
    expect(events.map((event) => event.type)).toEqual([
      "context-reset",
      "tenant-set",
      "query-dispatched",
    ]);
    expect(events[0]?.order).toBeLessThan(events[2]?.order ?? 0);
    expect(dispatchedContextVersion).toBe(1);

    const postQuerySnapshot = store.getSnapshot();
    expect(postQuerySnapshot.investigation.filters).toEqual({});
    expect(postQuerySnapshot.investigation.selectedEntities).toEqual([]);
    expect(postQuerySnapshot.investigation.cachedResultIds).toEqual([]);
    expect(postQuerySnapshot.investigation.queryText).toBe("event.dataset:auth");
  });
});
