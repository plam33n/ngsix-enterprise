import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";

export interface RuleMutationRequest {
  tenantId: string;
  ruleId: string;
  changes: Record<string, unknown>;
}

export type ResolveTenantState = (
  tenantId: string,
) => TenantLifecycleState | Promise<TenantLifecycleState>;

export type RuleMutationHandler<T> = (request: RuleMutationRequest) => T | Promise<T>;

export interface RuleRouteDependencies {
  resolveTenantState: ResolveTenantState;
}

export interface RuleRouteSuccess<T = unknown> {
  ok: true;
  status: 200;
  tenantId: string;
  data: T;
}

export interface RuleRouteError {
  ok: false;
  status: 403;
  error: {
    code: "TENANT_WRITE_BLOCKED";
    message: string;
    tenantId: string;
    state: "suspended" | "archived";
  };
}

export type RuleRouteResult<T = unknown> = RuleRouteSuccess<T> | RuleRouteError;

export interface RuleRoutes {
  mutateRule<T>(
    request: RuleMutationRequest,
    applyMutation: RuleMutationHandler<T>,
  ): Promise<RuleRouteResult<T>>;
}

function toWriteBlockedResponse(error: TenantWriteBlockedError): RuleRouteError {
  return {
    ok: false,
    status: 403,
    error: {
      code: error.code,
      message: error.message,
      tenantId: error.tenantId,
      state: error.state,
    },
  };
}

export function registerRuleRoutes(dependencies: RuleRouteDependencies): RuleRoutes {
  return {
    async mutateRule<T>(
      request: RuleMutationRequest,
      applyMutation: RuleMutationHandler<T>,
    ): Promise<RuleRouteResult<T>> {
      const state = await dependencies.resolveTenantState(request.tenantId);

      try {
        assertTenantWritable(request.tenantId, state);
      } catch (error) {
        if (error instanceof TenantWriteBlockedError) {
          return toWriteBlockedResponse(error);
        }
        throw error;
      }

      const data = await applyMutation(request);
      return {
        ok: true,
        status: 200,
        tenantId: request.tenantId,
        data,
      };
    },
  };
}
