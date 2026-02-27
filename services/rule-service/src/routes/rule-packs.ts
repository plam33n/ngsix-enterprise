import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";
import {
  ActivePointerToken,
  InMemoryRuleVersionStore,
  PointerConflictError,
} from "../rules/rule-version-store";

export type ResolveTenantState = (
  tenantId: string,
) => TenantLifecycleState | Promise<TenantLifecycleState>;

export interface RulePackRouteDependencies {
  resolveTenantState: ResolveTenantState;
  versionStore?: InMemoryRuleVersionStore;
  now?: () => string;
  actorUserId?: string;
}

export interface RulePackMutationRequest {
  tenantId: string;
  packId: string;
  definition: Record<string, unknown>;
  actorUserId?: string;
}

export interface RulePackActivateRequest {
  tenantId: string;
  packId: string;
  version: number;
  actorUserId?: string;
  expectedPointer?: ActivePointerToken;
}

export interface RulePackDeactivateRequest {
  tenantId: string;
  packId: string;
  actorUserId?: string;
  expectedPointer?: ActivePointerToken;
}

export interface RulePackData {
  packId: string;
  version: number | null;
  state: "draft" | "active" | "inactive";
}

export interface RulePackRouteError {
  ok: false;
  status: 403 | 404 | 409;
  error: {
    code:
      | "TENANT_WRITE_BLOCKED"
      | "RULE_PACK_VERSION_NOT_FOUND"
      | "RULE_PACK_ACTIVATION_CONFLICT"
      | "RULE_PACK_DEACTIVATION_CONFLICT";
    message: string;
    tenantId: string;
    state?: "suspended" | "archived";
  };
}

export interface RulePackRouteSuccess<T = unknown> {
  ok: true;
  status: 200;
  tenantId: string;
  data: T;
}

export type RulePackRouteResult<T = unknown> = RulePackRouteSuccess<T> | RulePackRouteError;

export interface RulePackRoutes {
  createDraft(
    request: RulePackMutationRequest,
  ): Promise<RulePackRouteResult<RulePackData>>;
  editDraft(
    request: RulePackMutationRequest,
  ): Promise<RulePackRouteResult<RulePackData>>;
  activate(
    request: RulePackActivateRequest,
  ): Promise<RulePackRouteResult<RulePackData>>;
  deactivate(
    request: RulePackDeactivateRequest,
  ): Promise<RulePackRouteResult<RulePackData>>;
}

function toWriteBlockedError(error: TenantWriteBlockedError): RulePackRouteError {
  return {
    ok: false,
    status: 403,
    error: {
      code: "TENANT_WRITE_BLOCKED",
      message: error.message,
      tenantId: error.tenantId,
      state: error.state,
    },
  };
}

function toRouteError(
  error: unknown,
  tenantId: string,
  mode: "activate" | "deactivate",
): RulePackRouteError {
  if (error instanceof PointerConflictError) {
    return {
      ok: false,
      status: 409,
      error: {
        code:
          mode === "activate" ? "RULE_PACK_ACTIVATION_CONFLICT" : "RULE_PACK_DEACTIVATION_CONFLICT",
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
        code: "RULE_PACK_VERSION_NOT_FOUND",
        message: error.message,
        tenantId,
      },
    };
  }

  throw error;
}

async function assertWritable(
  dependencies: RulePackRouteDependencies,
  tenantId: string,
): Promise<RulePackRouteError | null> {
  const state = await dependencies.resolveTenantState(tenantId);
  try {
    assertTenantWritable(tenantId, state);
    return null;
  } catch (error) {
    if (error instanceof TenantWriteBlockedError) {
      return toWriteBlockedError(error);
    }
    throw error;
  }
}

export function registerRulePackRoutes(dependencies: RulePackRouteDependencies): RulePackRoutes {
  const versionStore = dependencies.versionStore ?? new InMemoryRuleVersionStore();
  const now = dependencies.now ?? (() => new Date().toISOString());
  const defaultActor = dependencies.actorUserId ?? "system";

  return {
    async createDraft(
      request: RulePackMutationRequest,
    ): Promise<RulePackRouteResult<RulePackData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      const draft = versionStore.createRulePackDraft({
        tenantId: request.tenantId,
        packId: request.packId,
        definition: request.definition,
        createdBy: request.actorUserId ?? defaultActor,
        createdAt: now(),
      });

      return {
        ok: true,
        status: 200,
        tenantId: request.tenantId,
        data: {
          packId: request.packId,
          version: draft.metadata.version,
          state: "draft",
        },
      };
    },
    async editDraft(request: RulePackMutationRequest): Promise<RulePackRouteResult<RulePackData>> {
      return this.createDraft(request);
    },
    async activate(
      request: RulePackActivateRequest,
    ): Promise<RulePackRouteResult<RulePackData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      try {
        versionStore.activateRulePackVersion({
          tenantId: request.tenantId,
          id: request.packId,
          version: request.version,
          actor: request.actorUserId ?? defaultActor,
          occurredAt: now(),
          expectedPointer: request.expectedPointer,
        });

        return {
          ok: true,
          status: 200,
          tenantId: request.tenantId,
          data: {
            packId: request.packId,
            version: request.version,
            state: "active",
          },
        };
      } catch (error) {
        return toRouteError(error, request.tenantId, "activate");
      }
    },
    async deactivate(
      request: RulePackDeactivateRequest,
    ): Promise<RulePackRouteResult<RulePackData>> {
      const writeError = await assertWritable(dependencies, request.tenantId);
      if (writeError) {
        return writeError;
      }

      try {
        versionStore.deactivateRulePack({
          tenantId: request.tenantId,
          id: request.packId,
          actor: request.actorUserId ?? defaultActor,
          occurredAt: now(),
          expectedPointer: request.expectedPointer,
        });

        return {
          ok: true,
          status: 200,
          tenantId: request.tenantId,
          data: {
            packId: request.packId,
            version: null,
            state: "inactive",
          },
        };
      } catch (error) {
        return toRouteError(error, request.tenantId, "deactivate");
      }
    },
  };
}
