import { AuditEvent } from "../audit-event-schema";
import { AUDIT_INDEX_ALIAS, AuditEventStore } from "../audit-writer";

export type OpenSearchRefreshValue = false | "wait_for";

export interface OpenSearchIndexRequest {
  index: string;
  id: string;
  op_type: "create";
  refresh: OpenSearchRefreshValue;
  document: AuditEvent;
}

export interface OpenSearchSearchRequest {
  index: string;
  size: number;
  sort: string[];
  query: {
    match_all: Record<string, never>;
  };
}

export interface OpenSearchSearchHit {
  _source?: AuditEvent;
}

export interface OpenSearchClient {
  index(request: OpenSearchIndexRequest): unknown;
  search(request: OpenSearchSearchRequest): { hits?: { hits?: OpenSearchSearchHit[] } } | undefined;
}

export interface OpenSearchAuditEventStoreOptions {
  indexAlias?: string;
  refresh?: OpenSearchRefreshValue;
}

export class ImmutableAuditStoreOperationError extends Error {
  readonly code = "IMMUTABLE_AUDIT_STORE_OPERATION";

  constructor(operation: string) {
    super(`audit store does not allow mutable operation "${operation}"`);
    this.name = "ImmutableAuditStoreOperationError";
  }
}

export class OpenSearchAuditEventStore implements AuditEventStore {
  private readonly indexAlias: string;
  private readonly refresh: OpenSearchRefreshValue;

  constructor(
    private readonly client: OpenSearchClient,
    options: OpenSearchAuditEventStoreOptions = {},
  ) {
    this.indexAlias = options.indexAlias ?? AUDIT_INDEX_ALIAS;
    this.refresh = options.refresh ?? "wait_for";
  }

  append(event: AuditEvent): AuditEvent {
    const cloned = structuredClone(event);

    this.client.index({
      index: this.indexAlias,
      id: cloned.eventId,
      op_type: "create",
      refresh: this.refresh,
      document: cloned,
    });

    return structuredClone(cloned);
  }

  list(): AuditEvent[] {
    const response = this.client.search({
      index: this.indexAlias,
      size: 1000,
      sort: ["occurredAt:asc", "eventId:asc"],
      query: {
        match_all: {},
      },
    });

    return (response?.hits?.hits ?? [])
      .map((hit) => hit._source)
      .filter((event): event is AuditEvent => event !== undefined)
      .map((event) => structuredClone(event));
  }

  update(): never {
    throw new ImmutableAuditStoreOperationError("update");
  }

  delete(): never {
    throw new ImmutableAuditStoreOperationError("delete");
  }
}
