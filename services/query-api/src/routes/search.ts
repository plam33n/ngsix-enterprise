import { resolveActiveTenantContext, ResolveActiveTenantInput } from "../tenant-context";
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

export interface SearchRouteResult<T = unknown> {
  activeTenantId: string;
  scopedBody: OpenSearchQueryBody;
  data: T;
}

export async function handleSearchRequest<T>(
  request: SearchRouteRequest,
  executeSearch: SearchExecutor<T>,
): Promise<SearchRouteResult<T>> {
  const activeTenant = resolveActiveTenantContext({
    memberships: request.memberships,
    requestedTenantId: request.requestedTenantId,
    lastUsedTenantId: request.lastUsedTenantId,
  });

  const scopedBody = applyTenantScope(request.body, activeTenant.tenant_id);
  const data = await executeSearch({
    tenantId: activeTenant.tenant_id,
    body: scopedBody,
  });

  return {
    activeTenantId: activeTenant.tenant_id,
    scopedBody,
    data,
  };
}
