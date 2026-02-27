export type SearchApiSort = Array<Record<string, "asc" | "desc">>;

export interface SearchApiPage {
  from: number;
  size: number;
  total: number;
}

export interface SearchApiSuccessEnvelope<TItem> {
  ok: true;
  trace_id: string;
  tenant_id: string;
  schema_version: string;
  page: SearchApiPage;
  sort: SearchApiSort;
  items: TItem[];
}

export interface SearchApiErrorEnvelope {
  ok: false;
  trace_id: string;
  tenant_id: string | null;
  schema_version: string;
  error: {
    code:
      | "SEARCH_BACKEND_UNAVAILABLE"
      | "SEARCH_QUERY_INVALID"
      | "TENANT_ACCESS_DENIED"
      | "SEARCH_TIMEOUT"
      | string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export type SearchApiResult<TItem> = SearchApiSuccessEnvelope<TItem> | SearchApiErrorEnvelope;

export type SearchUiErrorState =
  | {
      code: "SEARCH_BACKEND_UNAVAILABLE";
      severity: "warning";
      title: "Search backend unavailable";
      retryable: true;
    }
  | {
      code: "SEARCH_QUERY_INVALID";
      severity: "error";
      title: "Invalid search query";
      retryable: false;
    }
  | {
      code: "TENANT_ACCESS_DENIED";
      severity: "error";
      title: "Tenant access denied";
      retryable: false;
      hardBlock: true;
    }
  | {
      code: "SEARCH_TIMEOUT";
      severity: "warning";
      title: "Search request timed out";
      retryable: true;
    }
  | {
      code: "UNKNOWN_SEARCH_ERROR";
      severity: "error";
      title: "Search failed";
      retryable: false;
    };

interface FetchLikeResponse {
  status: number;
  json(): Promise<unknown>;
}

type FetchLike = (
  input: string,
  init: {
    method: "POST";
    headers: Record<string, string>;
    body: string;
  },
) => Promise<FetchLikeResponse>;

export interface SearchApiClient {
  search(input: {
    memberships: Array<{ tenant_id: string; role: string; state: string }>;
    requestedTenantId: string | null;
    lastUsedTenantId: string | null;
    queryText: string;
    quickFilters: Array<{ field: string; value?: string | number | boolean; values?: Array<string> }>;
    from: number;
    size: number;
    sort: SearchApiSort;
  }): Promise<SearchApiResult<Record<string, unknown>>>;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toErrorEnvelope(code: string, message: string): SearchApiErrorEnvelope {
  return {
    ok: false,
    trace_id: "trace-unavailable",
    tenant_id: null,
    schema_version: "search.v1",
    error: {
      code,
      message,
    },
  };
}

function normalizeSearchEnvelope(payload: unknown): SearchApiResult<Record<string, unknown>> {
  if (!isObjectRecord(payload) || typeof payload.ok !== "boolean") {
    return toErrorEnvelope("UNKNOWN_SEARCH_ERROR", "search API returned invalid response envelope");
  }

  if (payload.ok) {
    const page = isObjectRecord(payload.page) ? payload.page : {};
    const from = typeof page.from === "number" ? page.from : 0;
    const size = typeof page.size === "number" ? page.size : 25;
    const total = typeof page.total === "number" ? page.total : 0;
    return {
      ok: true,
      trace_id: typeof payload.trace_id === "string" ? payload.trace_id : "trace-missing",
      tenant_id: typeof payload.tenant_id === "string" ? payload.tenant_id : "tenant-missing",
      schema_version: typeof payload.schema_version === "string" ? payload.schema_version : "search.v1",
      page: {
        from,
        size,
        total,
      },
      sort: Array.isArray(payload.sort) ? (payload.sort as SearchApiSort) : [],
      items: Array.isArray(payload.items) ? (payload.items as Record<string, unknown>[]) : [],
    };
  }

  const error = isObjectRecord(payload.error) ? payload.error : {};
  return {
    ok: false,
    trace_id: typeof payload.trace_id === "string" ? payload.trace_id : "trace-missing",
    tenant_id: typeof payload.tenant_id === "string" ? payload.tenant_id : null,
    schema_version: typeof payload.schema_version === "string" ? payload.schema_version : "search.v1",
    error: {
      code: typeof error.code === "string" ? error.code : "UNKNOWN_SEARCH_ERROR",
      message: typeof error.message === "string" ? error.message : "search request failed",
      ...(isObjectRecord(error.details) ? { details: error.details } : {}),
    },
  };
}

export function mapSearchErrorToUiState(
  error: SearchApiErrorEnvelope["error"],
): SearchUiErrorState {
  switch (error.code) {
    case "SEARCH_BACKEND_UNAVAILABLE":
      return {
        code: "SEARCH_BACKEND_UNAVAILABLE",
        severity: "warning",
        title: "Search backend unavailable",
        retryable: true,
      };
    case "SEARCH_QUERY_INVALID":
      return {
        code: "SEARCH_QUERY_INVALID",
        severity: "error",
        title: "Invalid search query",
        retryable: false,
      };
    case "TENANT_ACCESS_DENIED":
      return {
        code: "TENANT_ACCESS_DENIED",
        severity: "error",
        title: "Tenant access denied",
        retryable: false,
        hardBlock: true,
      };
    case "SEARCH_TIMEOUT":
      return {
        code: "SEARCH_TIMEOUT",
        severity: "warning",
        title: "Search request timed out",
        retryable: true,
      };
    default:
      return {
        code: "UNKNOWN_SEARCH_ERROR",
        severity: "error",
        title: "Search failed",
        retryable: false,
      };
  }
}

export function createSearchApiClient(options: {
  queryApiBaseUrl?: string;
  fetchImpl?: FetchLike;
} = {}): SearchApiClient {
  const queryApiBaseUrl = options.queryApiBaseUrl ?? "/query-api";
  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);

  return {
    async search(input) {
      try {
        const response = await fetchImpl(`${queryApiBaseUrl}/search`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        });
        const payload = await response.json();
        const normalized = normalizeSearchEnvelope(payload);
        if (!normalized.ok && response.status >= 500 && normalized.error.code === "UNKNOWN_SEARCH_ERROR") {
          return toErrorEnvelope("SEARCH_BACKEND_UNAVAILABLE", "search backend is unavailable");
        }
        return normalized;
      } catch (error) {
        return toErrorEnvelope(
          "SEARCH_BACKEND_UNAVAILABLE",
          error instanceof Error ? error.message : "network request failed",
        );
      }
    },
  };
}
