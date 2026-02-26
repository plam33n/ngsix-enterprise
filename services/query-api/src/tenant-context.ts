import { BuiltInRole } from "../../../packages/authz-core/src/role-matrix";
import { TenantLifecycleState } from "../../../packages/tenancy-model/src/tenant";

export interface QueryTenantMembership {
  tenant_id: string;
  role: BuiltInRole;
  state: TenantLifecycleState;
}

export interface ResolveActiveTenantInput {
  memberships: QueryTenantMembership[];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
}

export interface ResolvedActiveTenantContext {
  tenant_id: string;
  role: BuiltInRole;
  source: "requested" | "last_used" | "first_available";
}

export class ActiveTenantContextError extends Error {
  constructor(
    readonly code:
      | "NO_QUERYABLE_TENANTS"
      | "TENANT_UNAUTHORIZED"
      | "TENANT_ARCHIVED"
      | "TENANT_CONTEXT_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "ActiveTenantContextError";
  }
}

function isQueryableState(state: TenantLifecycleState): boolean {
  return state !== "archived";
}

function findMembership(
  memberships: QueryTenantMembership[],
  tenantId: string,
): QueryTenantMembership | undefined {
  return memberships.find((membership) => membership.tenant_id === tenantId);
}

export function resolveActiveTenantContext(
  input: ResolveActiveTenantInput,
): ResolvedActiveTenantContext {
  const memberships = input.memberships.filter((membership) => isQueryableState(membership.state));
  if (memberships.length === 0) {
    throw new ActiveTenantContextError(
      "NO_QUERYABLE_TENANTS",
      "user has no queryable tenant memberships",
    );
  }

  const requestedTenantId = input.requestedTenantId?.trim() ?? "";
  if (requestedTenantId) {
    const requestedMembership = findMembership(input.memberships, requestedTenantId);
    if (!requestedMembership) {
      throw new ActiveTenantContextError(
        "TENANT_UNAUTHORIZED",
        `tenant ${requestedTenantId} is not authorized for this user`,
      );
    }
    if (!isQueryableState(requestedMembership.state)) {
      throw new ActiveTenantContextError(
        "TENANT_ARCHIVED",
        `tenant ${requestedTenantId} is archived and cannot be queried`,
      );
    }
    return {
      tenant_id: requestedMembership.tenant_id,
      role: requestedMembership.role,
      source: "requested",
    };
  }

  const lastUsedTenantId = input.lastUsedTenantId?.trim() ?? "";
  if (lastUsedTenantId) {
    const lastUsedMembership = findMembership(memberships, lastUsedTenantId);
    if (lastUsedMembership) {
      return {
        tenant_id: lastUsedMembership.tenant_id,
        role: lastUsedMembership.role,
        source: "last_used",
      };
    }
  }

  const fallbackMembership = memberships[0];
  if (!fallbackMembership) {
    throw new ActiveTenantContextError(
      "TENANT_CONTEXT_REQUIRED",
      "active tenant context is required for query execution",
    );
  }

  return {
    tenant_id: fallbackMembership.tenant_id,
    role: fallbackMembership.role,
    source: "first_available",
  };
}
