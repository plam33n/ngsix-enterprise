import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";
import { AuditEventInput } from "../../../audit-service/src/audit-event-schema";

export interface RuleAuditWriter {
  write(input: AuditEventInput): unknown;
}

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
  auditWriter?: RuleAuditWriter;
  now?: () => string;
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

function appendRuleAuditEvent(
  dependencies: RuleRouteDependencies,
  request: RuleMutationRequest,
): void {
  if (!dependencies.auditWriter) {
    return;
  }

  dependencies.auditWriter.write({
    category: "rule_configuration",
    action: "rule_mutated",
    occurredAt: dependencies.now?.() ?? new Date().toISOString(),
    actor: {
      userId: "system",
      role: "service",
      tenantId: request.tenantId,
    },
    scope: {
      tenantId: request.tenantId,
      resourceType: "rule",
      resourceId: request.ruleId,
      platformWide: false,
    },
    evidence: {
      requestId: `rule-mutated:${request.tenantId}:${request.ruleId}`,
      reason: "rule mutation",
      after: request.changes,
    },
  });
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
      appendRuleAuditEvent(dependencies, request);
      return {
        ok: true,
        status: 200,
        tenantId: request.tenantId,
        data,
      };
    },
  };
}
