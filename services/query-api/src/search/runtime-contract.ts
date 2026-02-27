import { randomUUID } from "node:crypto";

export const SEARCH_SCHEMA_VERSION = "search.v1";

export type SearchRouteErrorCode =
  | "SEARCH_BACKEND_UNAVAILABLE"
  | "SEARCH_QUERY_INVALID"
  | "TENANT_ACCESS_DENIED"
  | "SEARCH_TIMEOUT";

export interface SearchRouteSuccessEnvelope<TItem> {
  ok: true;
  trace_id: string;
  tenant_id: string;
  schema_version: typeof SEARCH_SCHEMA_VERSION;
  page: {
    from: number;
    size: number;
    total: number;
  };
  sort: Array<Record<string, "asc" | "desc">>;
  items: TItem[];
}

export interface SearchRouteErrorEnvelope {
  ok: false;
  trace_id: string;
  tenant_id: string | null;
  schema_version: typeof SEARCH_SCHEMA_VERSION;
  error: {
    code: SearchRouteErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export type SearchRouteEnvelope<TItem> =
  | SearchRouteSuccessEnvelope<TItem>
  | SearchRouteErrorEnvelope;

export class SearchRouteKnownError extends Error {
  constructor(
    readonly status: 400 | 403 | 503 | 504,
    readonly code: SearchRouteErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "SearchRouteKnownError";
  }
}

export interface SearchExecutionResult<TItem> {
  total: number;
  items: TItem[];
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeTotal(total: unknown): number {
  if (typeof total === "number" && Number.isFinite(total) && total >= 0) {
    return Math.floor(total);
  }

  if (isObjectRecord(total) && typeof total.value === "number" && Number.isFinite(total.value)) {
    return Math.max(0, Math.floor(total.value));
  }

  return 0;
}

function normalizeItems<TItem>(items: unknown): TItem[] {
  if (!Array.isArray(items)) {
    return [];
  }
  return items as TItem[];
}

function fromOpenSearchResponse<TItem>(payload: Record<string, unknown>): SearchExecutionResult<TItem> {
  const hitsNode = isObjectRecord(payload.hits) ? payload.hits : null;
  if (!hitsNode) {
    throw new SearchRouteKnownError(
      503,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search backend response did not contain expected hits payload",
    );
  }

  const total = normalizeTotal(hitsNode.total);
  const hits = Array.isArray(hitsNode.hits) ? hitsNode.hits : [];
  const items = hits.map((entry) => {
    if (isObjectRecord(entry) && Object.prototype.hasOwnProperty.call(entry, "_source")) {
      return entry._source as TItem;
    }
    return entry as TItem;
  });

  return {
    total,
    items,
  };
}

export function toSearchExecutionResult<TItem>(payload: unknown): SearchExecutionResult<TItem> {
  if (!isObjectRecord(payload)) {
    throw new SearchRouteKnownError(
      503,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search backend response is not an object payload",
    );
  }

  if (Object.prototype.hasOwnProperty.call(payload, "hits")) {
    return fromOpenSearchResponse<TItem>(payload);
  }

  if (Object.prototype.hasOwnProperty.call(payload, "items")) {
    return {
      total: normalizeTotal(payload.total),
      items: normalizeItems<TItem>(payload.items),
    };
  }

  throw new SearchRouteKnownError(
    503,
    "SEARCH_BACKEND_UNAVAILABLE",
    "search backend response did not include items or hits payload",
  );
}

export function createSearchTraceId(input?: string | null): string {
  const normalized = input?.trim();
  return normalized ? normalized : randomUUID();
}

export function ensureOpenSearchIndexPattern(indexPattern: string): void {
  const normalized = indexPattern.trim();
  if (!normalized) {
    throw new SearchRouteKnownError(
      503,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search index pattern is missing from runtime configuration",
    );
  }

  const lowered = normalized.toLowerCase();
  if (
    lowered.includes("fixture") ||
    lowered.includes("mock") ||
    lowered.includes("placeholder")
  ) {
    throw new SearchRouteKnownError(
      503,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search index pattern is not mapped to runtime OpenSearch indexes",
      { indexPattern: normalized },
    );
  }
}

function resolveErrorStatus(errorCode: SearchRouteErrorCode): 400 | 403 | 503 | 504 {
  switch (errorCode) {
    case "SEARCH_QUERY_INVALID":
      return 400;
    case "TENANT_ACCESS_DENIED":
      return 403;
    case "SEARCH_TIMEOUT":
      return 504;
    default:
      return 503;
  }
}

function readErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") {
    return "";
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code.toUpperCase() : "";
}

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === "string" ? error : "search backend request failed";
}

export function mapSearchExecutionError(error: unknown): SearchRouteKnownError {
  if (error instanceof SearchRouteKnownError) {
    return error;
  }

  const errorCode = readErrorCode(error);
  if (errorCode === "TENANT_ACCESS_DENIED" || errorCode === "CROSS_TENANT_OVERRIDE") {
    return new SearchRouteKnownError(
      403,
      "TENANT_ACCESS_DENIED",
      "tenant access denied for search request",
    );
  }

  const message = readErrorMessage(error);
  const loweredMessage = message.toLowerCase();
  if (
    errorCode === "SEARCH_QUERY_INVALID" ||
    loweredMessage.includes("parse_exception") ||
    loweredMessage.includes("query_shard_exception") ||
    loweredMessage.includes("syntax")
  ) {
    return new SearchRouteKnownError(
      400,
      "SEARCH_QUERY_INVALID",
      "search query validation failed",
    );
  }

  if (
    errorCode === "SEARCH_TIMEOUT" ||
    errorCode === "TIMEOUT" ||
    loweredMessage.includes("timeout")
  ) {
    return new SearchRouteKnownError(504, "SEARCH_TIMEOUT", "search backend request timed out");
  }

  return new SearchRouteKnownError(
    503,
    "SEARCH_BACKEND_UNAVAILABLE",
    "search backend is unavailable",
  );
}

export function enforceResultTenantIsolation(items: unknown[], tenantId: string): void {
  for (const item of items) {
    if (!isObjectRecord(item)) {
      continue;
    }

    const candidate = typeof item.tenant_id === "string"
      ? item.tenant_id
      : typeof item.tenantId === "string"
        ? item.tenantId
        : null;
    if (candidate !== null && candidate !== tenantId) {
      throw new SearchRouteKnownError(
        403,
        "TENANT_ACCESS_DENIED",
        "search result payload contained cross-tenant record",
        {
          tenant_id: candidate,
          expected_tenant_id: tenantId,
        },
      );
    }
  }
}

export function toSearchSuccessEnvelope<TItem>(input: {
  traceId: string;
  tenantId: string;
  from: number;
  size: number;
  sort: Array<Record<string, "asc" | "desc">>;
  result: SearchExecutionResult<TItem>;
}): SearchRouteSuccessEnvelope<TItem> {
  return {
    ok: true,
    trace_id: input.traceId,
    tenant_id: input.tenantId,
    schema_version: SEARCH_SCHEMA_VERSION,
    page: {
      from: input.from,
      size: input.size,
      total: input.result.total,
    },
    sort: input.sort,
    items: input.result.items,
  };
}

export function toSearchErrorEnvelope(input: {
  traceId: string;
  tenantId: string | null;
  error: SearchRouteKnownError;
}): { status: 400 | 403 | 503 | 504; body: SearchRouteErrorEnvelope } {
  const status = resolveErrorStatus(input.error.code);
  return {
    status,
    body: {
      ok: false,
      trace_id: input.traceId,
      tenant_id: input.tenantId,
      schema_version: SEARCH_SCHEMA_VERSION,
      error: {
        code: input.error.code,
        message: input.error.message,
        ...(input.error.details ? { details: input.error.details } : {}),
      },
    },
  };
}
