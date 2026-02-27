import {
  ActiveTenantContextError,
  resolveActiveTenantContext,
  ResolveActiveTenantInput,
} from "../tenant-context";
import {
  compileSearchQuery,
  DEFAULT_SEARCH_SORT,
  SearchQuickFilter,
  SearchTimeRangeInput,
  validateSearchQueryText,
} from "../search/query-compiler";
import { applyTenantScope, OpenSearchQueryBody, TenantScopeViolationError } from "../search/query-scope";
import { resolveTierRoute, TierRouteResolution } from "../search/tier-router";
import {
  createSearchTraceId,
  enforceResultTenantIsolation,
  ensureOpenSearchIndexPattern,
  mapSearchExecutionError,
  SearchExecutionResult,
  SearchRouteErrorEnvelope,
  SearchRouteKnownError,
  SearchRouteSuccessEnvelope,
  toSearchErrorEnvelope,
  toSearchExecutionResult,
  toSearchSuccessEnvelope,
} from "../search/runtime-contract";

const DEFAULT_PAGE_FROM = 0;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export interface SearchRouteRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  traceId?: string | null;
  queryText?: string | null;
  quickFilters?: SearchQuickFilter[];
  timeRange?: SearchTimeRangeInput | null;
  size?: number;
  from?: number;
  sort?: Array<Record<string, "asc" | "desc">>;
}

export interface SearchExecutionInput {
  tenantId: string;
  traceId: string;
  indexPattern: string;
  tierRoute: TierRouteResolution;
  body: OpenSearchQueryBody;
}

export type SearchExecutor<T> = (input: SearchExecutionInput) => Promise<T> | T;

export interface SearchRouteSuccess<T = Record<string, unknown>> {
  status: 200;
  body: SearchRouteSuccessEnvelope<T>;
}

export interface SearchRouteError {
  status: 400 | 403 | 503 | 504;
  body: SearchRouteErrorEnvelope;
}

export type SearchRouteResult<T = Record<string, unknown>> = SearchRouteSuccess<T> | SearchRouteError;

function defaultTimeRange(nowInput: Date = new Date()): SearchTimeRangeInput {
  const now = nowInput.getTime();
  const from = new Date(now - 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString(),
    to: new Date(now).toISOString(),
  };
}

function normalizePageFrom(from?: number): number {
  if (typeof from !== "number" || !Number.isFinite(from)) {
    return DEFAULT_PAGE_FROM;
  }
  return Math.max(0, Math.floor(from));
}

function normalizePageSize(size?: number): number {
  if (typeof size !== "number" || !Number.isFinite(size)) {
    return DEFAULT_PAGE_SIZE;
  }
  return Math.max(1, Math.min(MAX_PAGE_SIZE, Math.floor(size)));
}

function mapTenantResolutionError(error: ActiveTenantContextError): SearchRouteKnownError {
  return new SearchRouteKnownError(
    403,
    "TENANT_ACCESS_DENIED",
    error.code === "TENANT_CONTEXT_REQUIRED"
      ? "active tenant context is required for search queries"
      : error.message,
    {
      reason: error.code,
    },
  );
}

function mapValidationError(issue: ReturnType<typeof validateSearchQueryText>): SearchRouteKnownError | null {
  if (!issue) {
    return null;
  }

  return new SearchRouteKnownError(400, "SEARCH_QUERY_INVALID", issue.message, {
    reason: issue.reason,
    position: issue.position,
  });
}

function asRuntimeError(error: unknown): SearchRouteKnownError {
  if (error instanceof SearchRouteKnownError) {
    return error;
  }
  if (error instanceof TenantScopeViolationError) {
    return new SearchRouteKnownError(403, "TENANT_ACCESS_DENIED", error.message);
  }
  return mapSearchExecutionError(error);
}

async function executeRuntimeSearch<T>(
  request: SearchRouteRequest,
  activeTenantId: string,
  traceId: string,
  executeSearch: SearchExecutor<T>,
): Promise<SearchRouteResult> {
  const requestedRange = request.timeRange ?? defaultTimeRange();
  const tierRoute = resolveTierRoute(requestedRange);
  ensureOpenSearchIndexPattern(tierRoute.indexPattern);

  const from = normalizePageFrom(request.from);
  const size = normalizePageSize(request.size);
  const sort = Array.isArray(request.sort) && request.sort.length > 0 ? request.sort : DEFAULT_SEARCH_SORT;

  const compiledBody = compileSearchQuery({
    queryText: request.queryText,
    quickFilters: request.quickFilters,
    timeRange: requestedRange,
    size,
    from,
    sort,
  });

  const scopedBody = applyTenantScope(compiledBody, activeTenantId);
  const backendPayload = await executeSearch({
    tenantId: activeTenantId,
    traceId,
    indexPattern: tierRoute.indexPattern,
    tierRoute,
    body: scopedBody,
  });

  const normalized: SearchExecutionResult<Record<string, unknown>> = toSearchExecutionResult(backendPayload);
  enforceResultTenantIsolation(normalized.items, activeTenantId);

  return {
    status: 200,
    body: toSearchSuccessEnvelope({
      traceId,
      tenantId: activeTenantId,
      from,
      size,
      sort,
      result: normalized,
    }),
  };
}

export async function handleSearchRequest<T>(
  request: SearchRouteRequest,
  executeSearch: SearchExecutor<T>,
): Promise<SearchRouteResult> {
  const traceId = createSearchTraceId(request.traceId);

  let activeTenantId: string | null = null;
  try {
    const activeTenant = resolveActiveTenantContext({
      memberships: request.memberships,
      requestedTenantId: request.requestedTenantId,
      lastUsedTenantId: request.lastUsedTenantId,
    });
    activeTenantId = activeTenant.tenant_id;

    const validationError = mapValidationError(validateSearchQueryText(request.queryText));
    if (validationError) {
      return toSearchErrorEnvelope({
        traceId,
        tenantId: activeTenantId,
        error: validationError,
      });
    }

    return await executeRuntimeSearch(request, activeTenantId, traceId, executeSearch);
  } catch (error) {
    const normalized = error instanceof ActiveTenantContextError
      ? mapTenantResolutionError(error)
      : asRuntimeError(error);
    return toSearchErrorEnvelope({
      traceId,
      tenantId: activeTenantId,
      error: normalized,
    });
  }
}
