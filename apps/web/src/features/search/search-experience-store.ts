import {
  createSearchEmptyStateModel,
  SearchEmptyStateModel,
} from "../../components/search/search-empty-state";
import {
  buildSearchTableRows,
  DEFAULT_SEARCH_COLUMNS,
  reorderColumns,
} from "../../components/search/search-table-model";
import {
  mapSearchErrorToUiState,
  SearchApiClient,
  SearchApiSort,
  SearchUiErrorState,
} from "../../lib/api/search-api-client";

export type SearchPageSize = 25 | 50 | 100;
export type SearchExecuteTrigger = "button" | "enter";

export interface SearchStateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class InMemorySearchStateStorage implements SearchStateStorage {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

export interface SearchExperienceSnapshot {
  tenantId: string;
  userId: string;
  queryDraft: string;
  queryApplied: string;
  filters: Record<string, string | string[]>;
  columns: string[];
  sort: SearchApiSort;
  page: {
    from: number;
    size: SearchPageSize;
    total: number;
  };
  items: Array<Record<string, unknown>>;
  rows: Array<Record<string, unknown>>;
  detailPanel: {
    eventId: string | null;
  };
  errorState: SearchUiErrorState | null;
  emptyState: SearchEmptyStateModel | null;
  lastExecutedBy: SearchExecuteTrigger | null;
}

interface PersistedSearchExperience {
  queryDraft: string;
  queryApplied: string;
  filters: Record<string, string | string[]>;
  columns: string[];
  sort: SearchApiSort;
  page: {
    from: number;
    size: SearchPageSize;
  };
}

const DEFAULT_SORT: SearchApiSort = [{ "@timestamp": "desc" }, { "event.id": "asc" }];

function cloneSort(sort: SearchApiSort): SearchApiSort {
  return sort.map((entry) => ({ ...entry }));
}

function cloneFilters(filters: Record<string, string | string[]>): Record<string, string | string[]> {
  return Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]),
  );
}

function toStorageKey(tenantId: string, userId: string): string {
  return `search-state:${tenantId}:${userId}`;
}

function normalizePageSize(size: number): SearchPageSize {
  if (size === 50 || size === 100) {
    return size;
  }
  return 25;
}

function normalizePersistedState(raw: string | null): PersistedSearchExperience | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSearchExperience>;
    const size = normalizePageSize(parsed.page?.size ?? 25);
    return {
      queryDraft: typeof parsed.queryDraft === "string" ? parsed.queryDraft : "",
      queryApplied: typeof parsed.queryApplied === "string" ? parsed.queryApplied : "",
      filters: parsed.filters ? cloneFilters(parsed.filters) : {},
      columns:
        Array.isArray(parsed.columns) && parsed.columns.length > 0
          ? [...parsed.columns]
          : DEFAULT_SEARCH_COLUMNS.map((column) => column.key),
      sort: Array.isArray(parsed.sort) && parsed.sort.length > 0 ? cloneSort(parsed.sort) : cloneSort(DEFAULT_SORT),
      page: {
        from: typeof parsed.page?.from === "number" ? Math.max(0, Math.floor(parsed.page.from)) : 0,
        size,
      },
    };
  } catch {
    return null;
  }
}

export class SearchExperienceStore {
  private readonly apiClient: SearchApiClient;
  private readonly storage: SearchStateStorage;

  private tenantId: string;
  private userId: string;
  private memberships: Array<{ tenant_id: string; role: string; state: string }>;
  private lastUsedTenantId: string | null;
  private queryDraft = "";
  private queryApplied = "";
  private filters: Record<string, string | string[]> = {};
  private columns = DEFAULT_SEARCH_COLUMNS.map((column) => column.key);
  private sort: SearchApiSort = cloneSort(DEFAULT_SORT);
  private pageFrom = 0;
  private pageSize: SearchPageSize = 25;
  private pageTotal = 0;
  private items: Array<Record<string, unknown>> = [];
  private detailPanelEventId: string | null = null;
  private errorState: SearchUiErrorState | null = null;
  private lastExecutedBy: SearchExecuteTrigger | null = null;

  constructor(input: {
    tenantId: string;
    userId: string;
    memberships: Array<{ tenant_id: string; role: string; state: string }>;
    lastUsedTenantId?: string | null;
    apiClient: SearchApiClient;
    storage?: SearchStateStorage;
  }) {
    this.tenantId = input.tenantId;
    this.userId = input.userId;
    this.memberships = input.memberships.map((membership) => ({ ...membership }));
    this.lastUsedTenantId = input.lastUsedTenantId ?? input.tenantId;
    this.apiClient = input.apiClient;
    this.storage = input.storage ?? new InMemorySearchStateStorage();
    this.restorePersistedState();
  }

  getSnapshot(): SearchExperienceSnapshot {
    const rows = buildSearchTableRows(this.columns, this.items);
    const emptyState = rows.length === 0
      ? createSearchEmptyStateModel({
          hasQuery: this.queryApplied.trim().length > 0,
          hasFilters: Object.keys(this.filters).length > 0,
        })
      : null;
    return {
      tenantId: this.tenantId,
      userId: this.userId,
      queryDraft: this.queryDraft,
      queryApplied: this.queryApplied,
      filters: cloneFilters(this.filters),
      columns: [...this.columns],
      sort: cloneSort(this.sort),
      page: {
        from: this.pageFrom,
        size: this.pageSize,
        total: this.pageTotal,
      },
      items: this.items.map((item) => ({ ...item })),
      rows,
      detailPanel: {
        eventId: this.detailPanelEventId,
      },
      errorState: this.errorState ? { ...this.errorState } : null,
      emptyState,
      lastExecutedBy: this.lastExecutedBy,
    };
  }

  setTenantUserContext(input: {
    tenantId: string;
    userId: string;
    memberships: Array<{ tenant_id: string; role: string; state: string }>;
    lastUsedTenantId?: string | null;
  }): void {
    this.tenantId = input.tenantId;
    this.userId = input.userId;
    this.memberships = input.memberships.map((membership) => ({ ...membership }));
    this.lastUsedTenantId = input.lastUsedTenantId ?? input.tenantId;
    this.restorePersistedState();
    this.items = [];
    this.pageTotal = 0;
    this.errorState = null;
    this.lastExecutedBy = null;
    this.detailPanelEventId = null;
  }

  setQueryDraft(query: string): void {
    this.queryDraft = query;
    this.resetPagination();
    this.persistState();
  }

  setFilters(filters: Record<string, string | string[]>): void {
    this.filters = cloneFilters(filters);
    this.resetPagination();
    this.persistState();
  }

  setSort(sort: SearchApiSort): void {
    this.sort = sort.length > 0 ? cloneSort(sort) : cloneSort(DEFAULT_SORT);
    this.resetPagination();
    this.persistState();
  }

  setPageSize(size: SearchPageSize): void {
    this.pageSize = normalizePageSize(size);
    this.pageFrom = 0;
    this.persistState();
  }

  setPage(pageNumber: number): void {
    const normalized = Number.isFinite(pageNumber) ? Math.max(1, Math.floor(pageNumber)) : 1;
    this.pageFrom = (normalized - 1) * this.pageSize;
    this.persistState();
  }

  setColumns(columns: string[]): void {
    this.columns = [...columns];
    this.persistState();
  }

  addColumn(columnKey: string): void {
    if (!this.columns.includes(columnKey)) {
      this.columns.push(columnKey);
      this.persistState();
    }
  }

  reorderColumns(nextOrder: string[]): void {
    this.columns = reorderColumns(this.columns, nextOrder);
    this.persistState();
  }

  resetFilters(): void {
    this.filters = {};
    this.queryDraft = "";
    this.queryApplied = "";
    this.sort = cloneSort(DEFAULT_SORT);
    this.resetPagination();
    this.persistState();
  }

  openDetailPanel(eventId: string): void {
    this.detailPanelEventId = eventId;
  }

  closeDetailPanel(): void {
    this.detailPanelEventId = null;
  }

  async executeSearch(trigger: SearchExecuteTrigger): Promise<void> {
    this.lastExecutedBy = trigger;
    this.queryApplied = this.queryDraft;
    this.persistState();

    const quickFilters = Object.entries(this.filters).map(([field, value]) => {
      if (Array.isArray(value)) {
        return { field, values: [...value] };
      }
      return { field, value };
    });

    const response = await this.apiClient.search({
      memberships: this.memberships,
      requestedTenantId: this.tenantId,
      lastUsedTenantId: this.lastUsedTenantId,
      queryText: this.queryApplied,
      quickFilters,
      from: this.pageFrom,
      size: this.pageSize,
      sort: cloneSort(this.sort),
    });

    if (!response.ok) {
      this.errorState = mapSearchErrorToUiState(response.error);
      this.items = [];
      this.pageTotal = 0;
      this.persistState();
      return;
    }

    this.items = response.items.map((item) => ({ ...item }));
    this.pageTotal = response.page.total;
    this.errorState = null;
    this.persistState();
  }

  private resetPagination(): void {
    this.pageFrom = 0;
  }

  private restorePersistedState(): void {
    const persisted = normalizePersistedState(this.storage.getItem(toStorageKey(this.tenantId, this.userId)));
    if (!persisted) {
      this.queryDraft = "";
      this.queryApplied = "";
      this.filters = {};
      this.columns = DEFAULT_SEARCH_COLUMNS.map((column) => column.key);
      this.sort = cloneSort(DEFAULT_SORT);
      this.pageFrom = 0;
      this.pageSize = 25;
      return;
    }

    this.queryDraft = persisted.queryDraft;
    this.queryApplied = persisted.queryApplied;
    this.filters = cloneFilters(persisted.filters);
    this.columns = [...persisted.columns];
    this.sort = cloneSort(persisted.sort);
    this.pageFrom = persisted.page.from;
    this.pageSize = persisted.page.size;
  }

  private persistState(): void {
    const persisted: PersistedSearchExperience = {
      queryDraft: this.queryDraft,
      queryApplied: this.queryApplied,
      filters: cloneFilters(this.filters),
      columns: [...this.columns],
      sort: cloneSort(this.sort),
      page: {
        from: this.pageFrom,
        size: this.pageSize,
      },
    };
    this.storage.setItem(toStorageKey(this.tenantId, this.userId), JSON.stringify(persisted));
  }
}
