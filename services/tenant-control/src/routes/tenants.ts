import { CustomRoleNotSupportedError } from "../../../../packages/authz-core/src/role-matrix";
import { TenantLifecycleState, TenantMembershipRecord, TenantRecord } from "../../../../packages/tenancy-model/src/tenant";
import { AuditEventInput } from "../../../audit-service/src/audit-event-schema";
import {
  ActorContext,
  AssignTenantRoleInput,
  AuthorizationError,
  InvalidTenantTransitionError,
  MembershipService,
  TenantNotFoundError,
} from "../membership-service";
import { TenantControlStorePersistenceError, TenantIdImmutableError } from "../store/postgres-tenant-control-store";

export interface TenantControlAuditWriter {
  write(input: AuditEventInput): unknown;
}

export interface TenantControlErrorPayload {
  code: string;
  message: string;
}

export interface TenantControlSuccessResponse<T> {
  status: 200 | 201;
  body: T;
}

export interface TenantControlErrorResponse {
  status: 400 | 403 | 404 | 409 | 422 | 500;
  error: TenantControlErrorPayload;
}

export type TenantControlRouteResponse<T> = TenantControlSuccessResponse<T> | TenantControlErrorResponse;

export interface TenantControlActorRequest {
  actor: ActorContext;
}

export interface CreateTenantRequest extends TenantControlActorRequest {
  body: {
    displayName: string;
  };
}

export interface RenameTenantRequest extends TenantControlActorRequest {
  tenantId: string;
  body: {
    displayName: string;
  };
}

export interface SetTenantStateRequest extends TenantControlActorRequest {
  tenantId: string;
}

export interface AssignTenantRoleRequest extends TenantControlActorRequest {
  tenantId: string;
  body: {
    userId: string;
    role: string;
  };
}

export interface UpdateTenantRoleRequest extends TenantControlActorRequest {
  tenantId: string;
  userId: string;
  body: {
    role: string;
  };
}

export interface TenantListResponse {
  tenants: TenantRecord[];
}

export interface TenantMutationResponse {
  tenant: TenantRecord;
}

export interface TenantMembershipMutationResponse {
  membership: TenantMembershipRecord;
}

export interface TenantControlRoutes {
  createTenant(request: CreateTenantRequest): TenantControlRouteResponse<TenantMutationResponse>;
  listTenants(request: TenantControlActorRequest): TenantControlRouteResponse<TenantListResponse>;
  renameTenant(request: RenameTenantRequest): TenantControlRouteResponse<TenantMutationResponse>;
  suspendTenant(request: SetTenantStateRequest): TenantControlRouteResponse<TenantMutationResponse>;
  archiveTenant(request: SetTenantStateRequest): TenantControlRouteResponse<TenantMutationResponse>;
  assignTenantRole(request: AssignTenantRoleRequest): TenantControlRouteResponse<TenantMembershipMutationResponse>;
  updateTenantRole(request: UpdateTenantRoleRequest): TenantControlRouteResponse<TenantMembershipMutationResponse>;
}

export interface TenantControlRouteDependencies {
  auditWriter?: TenantControlAuditWriter;
  now?: () => string;
}

function mapError(error: unknown): TenantControlErrorResponse {
  if (error instanceof AuthorizationError) {
    return {
      status: 403,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof TenantNotFoundError) {
    return {
      status: 404,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (
    error instanceof InvalidTenantTransitionError ||
    error instanceof TenantIdImmutableError ||
    error instanceof TenantControlStorePersistenceError
  ) {
    return {
      status: 409,
      error: {
        code: "TENANT_CONFLICT",
        message: error.message,
      },
    };
  }

  if (error instanceof CustomRoleNotSupportedError) {
    return {
      status: 422,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof Error) {
    return {
      status: 400,
      error: {
        code: "TENANT_CONTROL_BAD_REQUEST",
        message: error.message,
      },
    };
  }

  return {
    status: 500,
    error: {
      code: "TENANT_CONTROL_UNKNOWN_ERROR",
      message: "tenant control operation failed",
    },
  };
}

function toAssignInput(request: AssignTenantRoleRequest | UpdateTenantRoleRequest): AssignTenantRoleInput {
  return {
    tenantId: request.tenantId,
    userId: "userId" in request ? request.userId : request.body.userId,
    role: request.body.role,
  };
}

function toStateResponse(tenant: TenantRecord): TenantMutationResponse {
  return {
    tenant,
  };
}

function appendTenantAuditEvent(
  dependencies: TenantControlRouteDependencies,
  input: Omit<AuditEventInput, "occurredAt">,
): void {
  if (!dependencies.auditWriter) {
    return;
  }

  dependencies.auditWriter.write({
    ...input,
    occurredAt: dependencies.now?.() ?? new Date().toISOString(),
  });
}

export function registerTenantControlRoutes(
  service: MembershipService,
  dependencies: TenantControlRouteDependencies = {},
): TenantControlRoutes {
  return {
    createTenant(request) {
      try {
        const tenant = service.createTenant(
          {
            displayName: request.body.displayName,
          },
          request.actor,
        );
        appendTenantAuditEvent(dependencies, {
          category: "tenant_configuration",
          action: "tenant_created",
          actor: request.actor,
          scope: {
            tenantId: tenant.tenant_id,
            resourceType: "tenant",
            resourceId: tenant.tenant_id,
            platformWide: false,
          },
          evidence: {
            requestId: `tenant-created:${tenant.tenant_id}`,
            reason: "tenant lifecycle mutation",
            after: {
              displayName: tenant.display_name,
              state: tenant.state,
            },
          },
        });

        return {
          status: 201,
          body: toStateResponse(tenant),
        };
      } catch (error) {
        return mapError(error);
      }
    },

    listTenants(request) {
      try {
        return {
          status: 200,
          body: {
            tenants: service.listTenants(request.actor),
          },
        };
      } catch (error) {
        return mapError(error);
      }
    },

    renameTenant(request) {
      try {
        const tenant = service.renameTenant(request.tenantId, request.body.displayName, request.actor);
        appendTenantAuditEvent(dependencies, {
          category: "tenant_configuration",
          action: "tenant_renamed",
          actor: request.actor,
          scope: {
            tenantId: tenant.tenant_id,
            resourceType: "tenant",
            resourceId: tenant.tenant_id,
            platformWide: false,
          },
          evidence: {
            requestId: `tenant-renamed:${tenant.tenant_id}`,
            reason: "tenant lifecycle mutation",
            after: {
              displayName: tenant.display_name,
            },
          },
        });
        return {
          status: 200,
          body: toStateResponse(tenant),
        };
      } catch (error) {
        return mapError(error);
      }
    },

    suspendTenant(request) {
      try {
        const tenant = service.setTenantState(
          request.tenantId,
          "suspended" as TenantLifecycleState,
          request.actor,
        );
        appendTenantAuditEvent(dependencies, {
          category: "tenant_configuration",
          action: "tenant_suspended",
          actor: request.actor,
          scope: {
            tenantId: tenant.tenant_id,
            resourceType: "tenant",
            resourceId: tenant.tenant_id,
            platformWide: false,
          },
          evidence: {
            requestId: `tenant-suspended:${tenant.tenant_id}`,
            reason: "tenant lifecycle mutation",
            after: {
              state: tenant.state,
            },
          },
        });
        return {
          status: 200,
          body: toStateResponse(tenant),
        };
      } catch (error) {
        return mapError(error);
      }
    },

    archiveTenant(request) {
      try {
        const tenant = service.setTenantState(
          request.tenantId,
          "archived" as TenantLifecycleState,
          request.actor,
        );
        appendTenantAuditEvent(dependencies, {
          category: "tenant_configuration",
          action: "tenant_archived",
          actor: request.actor,
          scope: {
            tenantId: tenant.tenant_id,
            resourceType: "tenant",
            resourceId: tenant.tenant_id,
            platformWide: false,
          },
          evidence: {
            requestId: `tenant-archived:${tenant.tenant_id}`,
            reason: "tenant lifecycle mutation",
            after: {
              state: tenant.state,
            },
          },
        });
        return {
          status: 200,
          body: toStateResponse(tenant),
        };
      } catch (error) {
        return mapError(error);
      }
    },

    assignTenantRole(request) {
      try {
        const membership = service.assignTenantRole(toAssignInput(request), request.actor);
        appendTenantAuditEvent(dependencies, {
          category: "role_configuration",
          action: "tenant_role_assigned",
          actor: request.actor,
          scope: {
            tenantId: membership.tenant_id,
            resourceType: "role",
            resourceId: `${membership.tenant_id}:${membership.user_id}`,
            platformWide: false,
          },
          evidence: {
            requestId: `role-assigned:${membership.tenant_id}:${membership.user_id}`,
            reason: "role mutation",
            after: {
              userId: membership.user_id,
              role: membership.role,
            },
          },
        });
        return {
          status: 200,
          body: {
            membership,
          },
        };
      } catch (error) {
        return mapError(error);
      }
    },

    updateTenantRole(request) {
      try {
        const membership = service.assignTenantRole(toAssignInput(request), request.actor);
        appendTenantAuditEvent(dependencies, {
          category: "role_configuration",
          action: "tenant_role_updated",
          actor: request.actor,
          scope: {
            tenantId: membership.tenant_id,
            resourceType: "role",
            resourceId: `${membership.tenant_id}:${membership.user_id}`,
            platformWide: false,
          },
          evidence: {
            requestId: `role-updated:${membership.tenant_id}:${membership.user_id}`,
            reason: "role mutation",
            after: {
              userId: membership.user_id,
              role: membership.role,
            },
          },
        });
        return {
          status: 200,
          body: {
            membership,
          },
        };
      } catch (error) {
        return mapError(error);
      }
    },
  };
}
