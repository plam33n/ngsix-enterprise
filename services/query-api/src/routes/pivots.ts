import {
  ActiveTenantContextError,
  ResolveActiveTenantInput,
  resolveActiveTenantContext,
} from "../tenant-context";
import {
  PivotCaseContext,
  PivotHistoryEntry,
  PivotResolverError,
  PivotType,
  resolvePivotToSearch,
} from "../search/pivot-resolver";
import { applyTenantScope, OpenSearchQueryBody } from "../search/query-scope";
import { SearchTimeRangeInput } from "../search/query-compiler";
import { TierRouteResolution, resolveTierRoute } from "../search/tier-router";

export interface PivotRouteRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  pivot: PivotType;
  value: string;
  linkedCaseId?: string | null;
  timeRange: SearchTimeRangeInput;
  history?: PivotHistoryEntry[];
}

export interface PivotExecutionInput {
  tenantId: string;
  indexPattern: string;
  tierRoute: TierRouteResolution;
  body: OpenSearchQueryBody;
}

export type PivotExecutor<T> = (input: PivotExecutionInput) => Promise<T> | T;

export interface PivotRouteSuccess<T = unknown> {
  ok: true;
  activeTenantId: string;
  routing: {
    indexPattern: string;
    tiers: TierRouteResolution["tiers"];
    requestedRange: TierRouteResolution["requestedRange"];
  };
  scopedBody: OpenSearchQueryBody;
  history: PivotHistoryEntry[];
  nextPivot: PivotType | null;
  timeRange: SearchTimeRangeInput;
  caseContext: PivotCaseContext;
  data: T;
}

export interface PivotRouteError {
  ok: false;
  status: 400 | 403;
  error: {
    code:
      | "TenantContextRequired"
      | "TenantAccessDenied"
      | "PivotOrderInvalid"
      | "PivotInputInvalid"
      | "PivotHistoryInvalid";
    message: string;
  };
}

export type PivotRouteResult<T = unknown> = PivotRouteSuccess<T> | PivotRouteError;

function mapActiveTenantError(error: ActiveTenantContextError): PivotRouteError {
  if (error.code === "TENANT_CONTEXT_REQUIRED" || error.code === "NO_QUERYABLE_TENANTS") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for pivot queries",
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

function mapPivotResolverError(error: PivotResolverError): PivotRouteError {
  if (error.code === "PIVOT_ORDER_INVALID") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "PivotOrderInvalid",
        message: error.message,
      },
    };
  }

  if (error.code === "PIVOT_HISTORY_INVALID") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "PivotHistoryInvalid",
        message: error.message,
      },
    };
  }

  return {
    ok: false,
    status: 400,
    error: {
      code: "PivotInputInvalid",
      message: error.message,
    },
  };
}

export async function handlePivotRequest<T>(
  request: PivotRouteRequest,
  executePivot: PivotExecutor<T>,
): Promise<PivotRouteResult<T>> {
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

  let pivotResolution: ReturnType<typeof resolvePivotToSearch>;
  try {
    pivotResolution = resolvePivotToSearch({
      pivot: request.pivot,
      value: request.value,
      timeRange: request.timeRange,
      history: request.history ?? [],
      linkedCaseId: request.linkedCaseId,
    });
  } catch (error) {
    if (error instanceof PivotResolverError) {
      return mapPivotResolverError(error);
    }
    throw error;
  }

  const tierRoute = resolveTierRoute(request.timeRange);
  const scopedBody = applyTenantScope(pivotResolution.compiledBody, activeTenant.tenant_id);
  const data = await executePivot({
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
    history: pivotResolution.history,
    nextPivot: pivotResolution.nextPivot,
    timeRange: pivotResolution.timeRange,
    caseContext: pivotResolution.caseContext,
    data,
  };
}
