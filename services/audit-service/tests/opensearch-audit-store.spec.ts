import { describe, expect, it, vi } from "vitest";

import { createAuditEvent } from "../src/audit-event-schema";
import {
  ImmutableAuditStoreOperationError,
  OpenSearchAuditEventStore,
  OpenSearchClient,
} from "../src/stores/opensearch-audit-event-store";

function buildEvent(overrides: Partial<ReturnType<typeof createAuditEvent>> = {}) {
  const base = createAuditEvent({
    eventId: "evt-1",
    category: "authentication",
    action: "sign-in",
    occurredAt: "2026-02-26T21:20:00.000Z",
    actor: {
      userId: "user-1",
      role: "tenant_admin",
      tenantId: "tenant-1",
      ipAddress: "10.10.0.1",
      userAgent: "vitest",
    },
    scope: {
      tenantId: "tenant-1",
      resourceType: "authentication",
      resourceId: "session-1",
      platformWide: false,
    },
    evidence: {
      requestId: "req-1",
      correlationId: "corr-1",
      reason: "test",
      before: { authenticated: false },
      after: { authenticated: true },
    },
  });

  return {
    ...base,
    ...overrides,
  };
}

function createClientStub(): OpenSearchClient & {
  readonly indexCalls: Array<{
    index: string;
    id: string;
    op_type: "create";
  }>;
} {
  const documents = new Map<string, ReturnType<typeof buildEvent>>();
  const indexCalls: Array<{
    index: string;
    id: string;
    op_type: "create";
  }> = [];

  return {
    indexCalls,

    index(request) {
      indexCalls.push({
        index: request.index,
        id: request.id,
        op_type: request.op_type,
      });

      if (documents.has(request.id)) {
        throw new Error(`duplicate event id ${request.id}`);
      }

      documents.set(request.id, structuredClone(request.document));
      return { result: "created" };
    },

    search() {
      const hits = [...documents.values()].map((event) => ({
        _source: structuredClone(event),
      }));
      return { hits: { hits } };
    },
  };
}

describe("OpenSearchAuditEventStore", () => {
  it("appends audit records to audit-events alias using create-only semantics", () => {
    const client = createClientStub();
    const store = new OpenSearchAuditEventStore(client);
    const event = buildEvent();

    const persisted = store.append(event);
    const events = store.list();

    expect(persisted).toEqual(event);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(event);
    expect(client.indexCalls).toEqual([
      {
        index: "audit-events",
        id: "evt-1",
        op_type: "create",
      },
    ]);
  });

  it("explicitly rejects mutable update/delete operations", () => {
    const client = createClientStub();
    const store = new OpenSearchAuditEventStore(client);

    expect(() => store.update()).toThrow(ImmutableAuditStoreOperationError);
    expect(() => store.delete()).toThrow(ImmutableAuditStoreOperationError);
  });

  it("can run with mocked client methods only for append/search", () => {
    const index = vi.fn().mockReturnValue({ result: "created" });
    const search = vi.fn().mockReturnValue({ hits: { hits: [] } });
    const store = new OpenSearchAuditEventStore({
      index,
      search,
    });

    store.append(buildEvent({ eventId: "evt-2" }));
    store.list();

    expect(index).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
