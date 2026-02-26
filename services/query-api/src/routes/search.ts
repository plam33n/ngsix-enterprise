import {
  ActiveTenantContextError,
  resolveActiveTenantContext,
  ResolveActiveTenantInput,
} from "../tenant-context";
import { applyTenantScope, OpenSearchQueryBody } from "../search/query-scope";

export interface SearchRouteRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  body: OpenSearchQueryBody;
}

export interface SearchExecutionInput {
  tenantId: string;
  body: OpenSearchQueryBody;
}

export type SearchExecutor<T> = (input: SearchExecutionInput) => Promise<T> | T;

export interface SearchRouteSuccess<T = unknown> {
  ok: true;
  activeTenantId: string;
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

  const scopedBody = applyTenantScope(request.body, activeTenant.tenant_id);
  const data = await executeSearch({
    tenantId: activeTenant.tenant_id,
    body: scopedBody,
  });

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    scopedBody,
    data,
  };
}
