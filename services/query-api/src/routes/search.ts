import {
  ActiveTenantContextError,
  resolveActiveTenantContext,
  ResolveActiveTenantInput,
} from "../tenant-context";
import { compileSearchQuery, SearchQuickFilter, SearchTimeRangeInput } from "../search/query-compiler";
import { applyTenantScope, OpenSearchQueryBody } from "../search/query-scope";
import { resolveTierRoute, TierRouteResolution } from "../search/tier-router";

export interface SearchRouteRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  queryText?: string | null;
  quickFilters?: SearchQuickFilter[];
  timeRange?: SearchTimeRangeInput | null;
  size?: number;
  from?: number;
  sort?: Array<Record<string, "asc" | "desc">>;
}

export interface SearchExecutionInput {
  tenantId: string;
  indexPattern: string;
  tierRoute: TierRouteResolution;
  body: OpenSearchQueryBody;
}

export type SearchExecutor<T> = (input: SearchExecutionInput) => Promise<T> | T;

export interface SearchRouteSuccess<T = unknown> {
  ok: true;
  activeTenantId: string;
  routing: {
    indexPattern: string;
    tiers: TierRouteResolution["tiers"];
    requestedRange: TierRouteResolution["requestedRange"];
  };
  scopedBody: OpenSearchQueryBody;
  data: T;
}

export interface SearchRouteError {
  ok: false;
  status: 400 | 403;
  error: {
    code: "TenantContextRequired" | "TenantAccessDenied";
    message: string;
  };
}

export type SearchRouteResult<T = unknown> = SearchRouteSuccess<T> | SearchRouteError;

function defaultTimeRange(nowInput: Date = new Date()): SearchTimeRangeInput {
  const now = nowInput.getTime();
  const from = new Date(now - 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString(),
    to: new Date(now).toISOString(),
  };
}

function mapActiveTenantError(error: ActiveTenantContextError): SearchRouteError {
  if (error.code === "TENANT_CONTEXT_REQUIRED" || error.code === "NO_QUERYABLE_TENANTS") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for search queries",
      },
    };
  }

  return {
    ok: false,
    status: 403,
    error: {
      code: "TenantAccessDenied",
      message: error.message,
    },
  };
}

export async function handleSearchRequest<T>(
  request: SearchRouteRequest,
  executeSearch: SearchExecutor<T>,
): Promise<SearchRouteResult<T>> {
  let activeTenant: ReturnType<typeof resolveActiveTenantContext>;
  try {
    activeTenant = resolveActiveTenantContext({
      memberships: request.memberships,
      requestedTenantId: request.requestedTenantId,
      lastUsedTenantId: request.lastUsedTenantId,
    });
  } catch (error) {
    if (error instanceof ActiveTenantContextError) {
      return mapActiveTenantError(error);
    }
    throw error;
  }

  const requestedRange = request.timeRange ?? defaultTimeRange();
  const tierRoute = resolveTierRoute(requestedRange);
  const compiledBody = compileSearchQuery({
    queryText: request.queryText,
    quickFilters: request.quickFilters,
    timeRange: requestedRange,
    size: request.size,
    from: request.from,
    sort: request.sort,
  });
  const scopedBody = applyTenantScope(compiledBody, activeTenant.tenant_id);
  const data = await executeSearch({
    tenantId: activeTenant.tenant_id,
    indexPattern: tierRoute.indexPattern,
    tierRoute,
    body: scopedBody,
  });

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    routing: {
      indexPattern: tierRoute.indexPattern,
      tiers: tierRoute.tiers,
      requestedRange: tierRoute.requestedRange,
    },
    scopedBody,
    data,
  };
}
