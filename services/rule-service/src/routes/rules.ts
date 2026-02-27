import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";
import { AuditEventInput } from "../../../audit-service/src/audit-event-schema";
import {
  ActivePointerToken,
  InMemoryRuleVersionStore,
  PointerConflictError,
} from "../rules/rule-version-store";
import {
  RuleDryRunError,
  RuleValidationError,
  runRuleDryRun,
  validateRuleSyntax,
} from "../rules/rule-validation";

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
  versionStore?: InMemoryRuleVersionStore;
  loadRecentEvents?: (
    tenantId: string,
    ruleId: string,
  ) => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  dryRunSampleLimit?: number;
  auditWriter?: RuleAuditWriter;
  now?: () => string;
  actorUserId?: string;
}

export interface RuleRouteSuccess<T = unknown> {
  ok: true;
  status: 200;
  tenantId: string;
  data: T;
}

export interface RuleRouteError {
  ok: false;
  status: 400 | 403 | 404 | 409;
  error: {
    code:
      | "TENANT_WRITE_BLOCKED"
      | "RULE_VERSION_NOT_FOUND"
      | "RULE_ACTIVATION_CONFLICT"
      | "RULE_DEACTIVATION_CONFLICT"
      | "RULE_VALIDATION_FAILED"
      | "RULE_DRY_RUN_FAILED";
    message: string;
    tenantId: string;
    state?: "suspended" | "archived";
  };
}

export type RuleRouteResult<T = unknown> = RuleRouteSuccess<T> | RuleRouteError;

export interface RuleRoutes {
  mutateRule<T>(
    request: RuleMutationRequest,
    applyMutation: RuleMutationHandler<T>,
  ): Promise<RuleRouteResult<T>>;
  createRuleDraft(
    request: RuleDraftMutationRequest,
  ): Promise<RuleRouteResult<RuleLifecycleData>>;
  editRuleDraft(
    request: RuleDraftMutationRequest,
  ): Promise<RuleRouteResult<RuleLifecycleData>>;
  activateRule(
    request: RuleActivateRequest,
  ): Promise<RuleRouteResult<RuleLifecycleData>>;
  deactivateRule(
    request: RuleDeactivateRequest,
  ): Promise<RuleRouteResult<RuleLifecycleData>>;
}

export interface RuleDraftMutationRequest {
  tenantId: string;
  ruleId: string;
  changes: Record<string, unknown>;
  actorUserId?: string;
}

export interface RuleActivateRequest {
  tenantId: string;
  ruleId: string;
  version: number;
  actorUserId?: string;
  expectedPointer?: ActivePointerToken;
}

export interface RuleDeactivateRequest {
  tenantId: string;
  ruleId: string;
  actorUserId?: string;
  expectedPointer?: ActivePointerToken;
}

export interface RuleLifecycleData {
  ruleId: string;
  version: number | null;
  state: "draft" | "active" | "inactive";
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
  action = "rule_mutated",
): void {
  if (!dependencies.auditWriter) {
    return;
  }

  dependencies.auditWriter.write({
    category: "rule_configuration",
    action,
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
      reason: action,
      after: request.changes,
    },
  });
}

function toRuleVersionError(
  error: unknown,
  tenantId: string,
  mode: "activate" | "deactivate",
): RuleRouteError {
  if (error instanceof PointerConflictError) {
    return {
      ok: false,
      status: 409,
      error: {
        code: mode === "activate" ? "RULE_ACTIVATION_CONFLICT" : "RULE_DEACTIVATION_CONFLICT",
        message: error.message,
        tenantId,
      },
    };
  }

  if (error instanceof Error && "code" in error && error.code === "VERSION_NOT_FOUND") {
    return {
      ok: false,
      status: 404,
      error: {
        code: "RULE_VERSION_NOT_FOUND",
        message: error.message,
        tenantId,
      },
    };
  }

  throw error;
}

async function assertWritable(
  dependencies: RuleRouteDependencies,
  tenantId: string,
): Promise<RuleRouteError | null> {
  const state = await dependencies.resolveTenantState(tenantId);

  try {
    assertTenantWritable(tenantId, state);
    return null;
  } catch (error) {
    if (error instanceof TenantWriteBlockedError) {
      return toWriteBlockedResponse(error);
    }
    throw error;
  }
}

export function registerRuleRoutes(dependencies: RuleRouteDependencies): RuleRoutes {
  const versionStore = dependencies.versionStore ?? new InMemoryRuleVersionStore();
  const loadRecentEvents =
    dependencies.loadRecentEvents ?? (async () => [] as Array<Record<string, unknown>>);
  const dryRunSampleLimit = dependencies.dryRunSampleLimit ?? 500;
  const now = dependencies.now ?? (() => new Date().toISOString());
  const defaultActor = dependencies.actorUserId ?? "system";

  return {
    async mutateRule<T>(
      request: RuleMutationRequest,
      applyMutation: RuleMutationHandler<T>,
    ): Promise<RuleRouteResult<T>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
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
    async createRuleDraft(request: RuleDraftMutationRequest): Promise<RuleRouteResult<RuleLifecycleData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      const draft = versionStore.createRuleDraft({
        tenantId: request.tenantId,
        ruleId: request.ruleId,
        definition: request.changes,
        createdBy: request.actorUserId ?? defaultActor,
        createdAt: now(),
      });

      appendRuleAuditEvent(
        dependencies,
        {
          tenantId: request.tenantId,
          ruleId: request.ruleId,
          changes: request.changes,
        },
        "rule_draft_created",
      );

      return {
        ok: true,
        status: 200,
        tenantId: request.tenantId,
        data: {
          ruleId: request.ruleId,
          version: draft.metadata.version,
          state: "draft",
        },
      };
    },
    async editRuleDraft(request: RuleDraftMutationRequest): Promise<RuleRouteResult<RuleLifecycleData>> {
      return this.createRuleDraft(request);
    },
    async activateRule(request: RuleActivateRequest): Promise<RuleRouteResult<RuleLifecycleData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      const targetVersion = versionStore
        .listRuleVersions(request.tenantId, request.ruleId)
        .find((candidate) => candidate.metadata.version === request.version);
      if (!targetVersion) {
        return {
          ok: false,
          status: 404,
          error: {
            code: "RULE_VERSION_NOT_FOUND",
            message: "Rule version does not exist.",
            tenantId: request.tenantId,
          },
        };
      }

      try {
        const parsed = validateRuleSyntax(targetVersion.definition);
        const recentEvents = await loadRecentEvents(request.tenantId, request.ruleId);
        const dryRun = runRuleDryRun(parsed, recentEvents, dryRunSampleLimit);
        const pointer = versionStore.activateRuleVersion({
          tenantId: request.tenantId,
          id: request.ruleId,
          version: request.version,
          actor: request.actorUserId ?? defaultActor,
          occurredAt: now(),
          expectedPointer: request.expectedPointer,
        });

        appendRuleAuditEvent(
          dependencies,
          {
            tenantId: request.tenantId,
            ruleId: request.ruleId,
            changes: {
              version: request.version,
              dryRun,
              activePointer: pointer,
            },
          },
          "rule_activated",
        );

        return {
          ok: true,
          status: 200,
          tenantId: request.tenantId,
          data: {
            ruleId: request.ruleId,
            version: request.version,
            state: "active",
          },
        };
      } catch (error) {
        if (error instanceof RuleValidationError) {
          return {
            ok: false,
            status: 400,
            error: {
              code: "RULE_VALIDATION_FAILED",
              message: error.message,
              tenantId: request.tenantId,
            },
          };
        }

        if (error instanceof RuleDryRunError) {
          return {
            ok: false,
            status: 400,
            error: {
              code: "RULE_DRY_RUN_FAILED",
              message: error.message,
              tenantId: request.tenantId,
            },
          };
        }

        return toRuleVersionError(error, request.tenantId, "activate");
      }
    },
    async deactivateRule(request: RuleDeactivateRequest): Promise<RuleRouteResult<RuleLifecycleData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      try {
        const pointer = versionStore.deactivateRule({
          tenantId: request.tenantId,
          id: request.ruleId,
          actor: request.actorUserId ?? defaultActor,
          occurredAt: now(),
          expectedPointer: request.expectedPointer,
        });

        appendRuleAuditEvent(
          dependencies,
          {
            tenantId: request.tenantId,
            ruleId: request.ruleId,
            changes: {
              activePointer: pointer,
            },
          },
          "rule_deactivated",
        );

        return {
          ok: true,
          status: 200,
          tenantId: request.tenantId,
          data: {
            ruleId: request.ruleId,
            version: null,
            state: "inactive",
          },
        };
      } catch (error) {
        return toRuleVersionError(error, request.tenantId, "deactivate");
      }
    },
  };
}
