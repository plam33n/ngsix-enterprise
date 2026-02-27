import { describe, expect, it } from "vitest";

import { InMemoryRuntimeStateStorage, RuntimeSessionStore } from "../src/state/runtime-session-store";

describe("runtime workflow persistence", () => {
  it("persists saved search, alert filter, and case draft across restart", () => {
    const storage = new InMemoryRuntimeStateStorage();

    const firstSession = new RuntimeSessionStore({
      tenantId: "tenant-alpha",
      userId: "analyst-a",
      storage,
    });

    firstSession.setSavedSearch("saved-search-01");
    firstSession.setAlertFilter("alert-filter-high");
    firstSession.setCaseDraft("case-draft-9");

    const restartedSession = new RuntimeSessionStore({
      tenantId: "tenant-alpha",
      userId: "analyst-a",
      storage,
    });

    expect(restartedSession.getSnapshot()).toEqual({
      savedSearchId: "saved-search-01",
      alertFilterId: "alert-filter-high",
      caseDraftId: "case-draft-9",
    });
  });
});
