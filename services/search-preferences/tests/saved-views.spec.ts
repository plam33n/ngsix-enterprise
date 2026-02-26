import { describe, expect, it } from "vitest";

import {
  InMemorySavedViewStore,
  SavedViewAccessDeniedError,
  SavedViewPayload,
} from "../src/saved-view-store";
import { registerSavedViewRoutes } from "../src/routes/saved-views";

function payload(overrides: Partial<SavedViewPayload> = {}): SavedViewPayload {
  return {
    query: "event.dataset:auth",
    filters: {
      severity: "high",
    },
    columns: ["time", "event.dataset", "host.name"],
    sort: [{ field: "time", direction: "desc" }],
    density: "compact",
    timeRange: {
      amount: 24,
      unit: "hours",
    },
    ...overrides,
  };
}

function createStore(): InMemorySavedViewStore {
  let counter = 0;
  return new InMemorySavedViewStore({
    now: () => "2026-02-26T23:00:00.000Z",
    idGenerator: () => {
      counter += 1;
      return `view-${counter}`;
    },
  });
}

describe("saved view store tenant isolation", () => {
  it("keeps saved views isolated per tenant", () => {
    const store = createStore();
    store.createPersonalView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      name: "Alpha Hunt",
      payload: payload(),
    });
    store.createPersonalView({
      tenantId: "tenant-bravo",
      userId: "user-a",
      name: "Bravo Hunt",
      payload: payload({ query: "event.dataset:network" }),
    });

    expect(
      store.listPersonalViews({
        tenantId: "tenant-alpha",
        userId: "user-a",
      }),
    ).toHaveLength(1);
    expect(
      store.listPersonalViews({
        tenantId: "tenant-bravo",
        userId: "user-a",
      }),
    ).toHaveLength(1);
  });
});

describe("saved view store user isolation", () => {
  it("rejects cross-user update and delete attempts", () => {
    const store = createStore();
    const view = store.createPersonalView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      name: "My View",
      payload: payload(),
    });

    expect(() =>
      store.updatePersonalView({
        tenantId: "tenant-alpha",
        userId: "user-b",
        viewId: view.id,
        name: "Hijacked",
      }),
    ).toThrow(SavedViewAccessDeniedError);

    expect(() =>
      store.deletePersonalView(
        {
          tenantId: "tenant-alpha",
          userId: "user-b",
        },
        view.id,
      ),
    ).toThrow(SavedViewAccessDeniedError);
  });
});

describe("saved view default behavior", () => {
  it("replaces personal default deterministically and falls back to tenant system default", () => {
    const store = createStore();
    const systemDefault = store.upsertSystemDefault("tenant-alpha", {
      name: "Tenant Default",
      payload: payload({ query: "event.kind:alert" }),
    });
    const first = store.createPersonalView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      name: "First",
      payload: payload({ query: "severity:critical" }),
      setAsDefault: true,
    });
    const second = store.createPersonalView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      name: "Second",
      payload: payload({ query: "severity:medium" }),
    });

    const replaced = store.setPersonalDefault(
      {
        tenantId: "tenant-alpha",
        userId: "user-a",
      },
      second.id,
    );
    expect(replaced?.id).toBe(second.id);
    expect(store.loadDefaultView({ tenantId: "tenant-alpha", userId: "user-a" })?.id).toBe(second.id);

    store.setPersonalDefault(
      {
        tenantId: "tenant-alpha",
        userId: "user-a",
      },
      null,
    );
    expect(store.loadDefaultView({ tenantId: "tenant-alpha", userId: "user-a" })?.id).toBe(systemDefault.id);
    expect(first.id).not.toBe(systemDefault.id);
  });
});

describe("saved view routes", () => {
  it("supports personal view lifecycle with no-sharing guarantees", () => {
    const store = createStore();
    const routes = registerSavedViewRoutes(store);

    const created = routes.createSavedView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-a",
      name: "Hunt View",
      payload: payload(),
      setAsDefault: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      throw new Error("expected create to succeed");
    }

    const list = routes.listSavedViews({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-a",
    });
    expect(list.ok).toBe(true);
    if (!list.ok) {
      throw new Error("expected list to succeed");
    }
    expect(list.data).toHaveLength(1);

    const updated = routes.updateSavedView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-a",
      viewId: created.data.id,
      name: "Hunt View Updated",
    });
    expect(updated).toMatchObject({
      ok: true,
      status: 200,
      data: {
        id: created.data.id,
        name: "Hunt View Updated",
      },
    });

    const defaultView = routes.loadDefaultView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-a",
    });
    expect(defaultView).toMatchObject({
      ok: true,
      data: {
        id: created.data.id,
      },
    });

    const deleted = routes.deleteSavedView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-a",
      viewId: created.data.id,
    });
    expect(deleted).toEqual({
      ok: true,
      status: 200,
      data: { deleted: true },
    });
  });

  it("rejects explicit cross-user access attempts", () => {
    const store = createStore();
    const routes = registerSavedViewRoutes(store);
    const view = store.createPersonalView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      name: "Owner View",
      payload: payload(),
    });

    const deniedList = routes.listSavedViews({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-b",
    });
    expect(deniedList).toMatchObject({
      ok: false,
      status: 403,
      error: {
        code: "SAVED_VIEW_FORBIDDEN",
      },
    });

    const deniedUpdate = routes.updateSavedView({
      tenantId: "tenant-alpha",
      userId: "user-a",
      actorUserId: "user-b",
      viewId: view.id,
      name: "attempted takeover",
    });
    expect(deniedUpdate).toMatchObject({
      ok: false,
      status: 403,
      error: {
        code: "SAVED_VIEW_FORBIDDEN",
      },
    });
  });
});
