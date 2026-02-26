import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";
import {
  IngestSourceType,
  MANDATORY_DAY1_SOURCES,
} from "../../../../packages/ingest-contracts/src/source-types";
import {
  SourceOnboardingStore,
  SourceReadinessSnapshot,
  TenantSourceKey,
  TenantSourceState,
} from "../source-onboarding-store";

const SOURCE_ENABLEMENT_THRESHOLDS = {
  parseSuccessRate: 0.99,
  schemaConformanceRate: 0.98,
  transportDeliveryRate: 0.99,
  minimumSamples: 500,
  trailingWindowMinutes: 15,
} as const;

const SECURITY_ADMIN_ROLES = ["platform_admin", "tenant_admin"] as const;

type SourceOnboardingRole = "platform_admin" | "tenant_admin" | "analyst" | "auditor";

export interface EnableSourceRequest {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  requestedByRole: SourceOnboardingRole;
  readiness: SourceReadinessSnapshot;
  requestedBackfillFrom?: string | null;
}

export type ResolveTenantState = (
  tenantId: string,
) => TenantLifecycleState | Promise<TenantLifecycleState>;

export interface SourceOnboardingDependencies {
  resolveTenantState: ResolveTenantState;
  store: SourceOnboardingStore;
  now?: () => string;
}

interface ReadinessFailure {
  metric: "parseSuccessRate" | "schemaConformanceRate" | "transportDeliveryRate" | "sampleEvents" | "trailingWindowMinutes";
  expected: number;
  actual: number;
}

interface SourceOnboardingErrorPayload {
  code:
    | "TENANT_WRITE_BLOCKED"
    | "INGEST_SOURCE_UNAUTHORIZED"
    | "INGEST_SOURCE_UNSUPPORTED_TYPE"
    | "INGEST_SOURCE_NOT_READY"
    | "INGEST_SOURCE_BACKFILL_NOT_SUPPORTED";
  message: string;
  details?: {
    failures?: ReadinessFailure[];
  };
}

export interface EnableSourceSuccess {
  ok: true;
  status: 201;
  data: TenantSourceState;
}

export interface EnableSourceError {
  ok: false;
  status: 400 | 403 | 409 | 422;
  error: SourceOnboardingErrorPayload;
}

export type EnableSourceResult = EnableSourceSuccess | EnableSourceError;

export interface SourceOnboardingRoutes {
  enableSource(request: EnableSourceRequest): Promise<EnableSourceResult>;
  getSourceState(request: TenantSourceKey): TenantSourceState | null;
}

function toWriteBlockedResponse(error: TenantWriteBlockedError): EnableSourceError {
  return {
    ok: false,
    status: 403,
    error: {
      code: error.code,
      message: error.message,
    },
  };
}

function isSupportedDay1Source(sourceType: IngestSourceType): boolean {
  return MANDATORY_DAY1_SOURCES.includes(sourceType);
}

function hasSecurityAdminRole(role: SourceOnboardingRole): boolean {
  return SECURITY_ADMIN_ROLES.includes(role as (typeof SECURITY_ADMIN_ROLES)[number]);
}

function hasBackfillRequest(requestedBackfillFrom?: string | null): boolean {
  if (requestedBackfillFrom === undefined || requestedBackfillFrom === null) {
    return false;
  }
  return requestedBackfillFrom.trim().length > 0;
}

function evaluateReadiness(readiness: SourceReadinessSnapshot): ReadinessFailure[] {
  const failures: ReadinessFailure[] = [];

  if (readiness.parseSuccessRate < SOURCE_ENABLEMENT_THRESHOLDS.parseSuccessRate) {
    failures.push({
      metric: "parseSuccessRate",
      expected: SOURCE_ENABLEMENT_THRESHOLDS.parseSuccessRate,
      actual: readiness.parseSuccessRate,
    });
  }

  if (readiness.schemaConformanceRate < SOURCE_ENABLEMENT_THRESHOLDS.schemaConformanceRate) {
    failures.push({
      metric: "schemaConformanceRate",
      expected: SOURCE_ENABLEMENT_THRESHOLDS.schemaConformanceRate,
      actual: readiness.schemaConformanceRate,
    });
  }

  if (readiness.transportDeliveryRate < SOURCE_ENABLEMENT_THRESHOLDS.transportDeliveryRate) {
    failures.push({
      metric: "transportDeliveryRate",
      expected: SOURCE_ENABLEMENT_THRESHOLDS.transportDeliveryRate,
      actual: readiness.transportDeliveryRate,
    });
  }

  if (readiness.sampleEvents < SOURCE_ENABLEMENT_THRESHOLDS.minimumSamples) {
    failures.push({
      metric: "sampleEvents",
      expected: SOURCE_ENABLEMENT_THRESHOLDS.minimumSamples,
      actual: readiness.sampleEvents,
    });
  }

  if (readiness.trailingWindowMinutes !== SOURCE_ENABLEMENT_THRESHOLDS.trailingWindowMinutes) {
    failures.push({
      metric: "trailingWindowMinutes",
      expected: SOURCE_ENABLEMENT_THRESHOLDS.trailingWindowMinutes,
      actual: readiness.trailingWindowMinutes,
    });
  }

  return failures;
}

export function registerSourceOnboardingRoutes(
  dependencies: SourceOnboardingDependencies,
): SourceOnboardingRoutes {
  return {
    async enableSource(request: EnableSourceRequest): Promise<EnableSourceResult> {
      if (!isSupportedDay1Source(request.sourceType)) {
        return {
          ok: false,
          status: 422,
          error: {
            code: "INGEST_SOURCE_UNSUPPORTED_TYPE",
            message: `source ${request.sourceType} is not in the mandatory day-1 source set`,
          },
        };
      }

      if (!hasSecurityAdminRole(request.requestedByRole)) {
        return {
          ok: false,
          status: 403,
          error: {
            code: "INGEST_SOURCE_UNAUTHORIZED",
            message: "only security admin roles can enable ingest sources",
          },
        };
      }

      if (hasBackfillRequest(request.requestedBackfillFrom)) {
        return {
          ok: false,
          status: 409,
          error: {
            code: "INGEST_SOURCE_BACKFILL_NOT_SUPPORTED",
            message: "source onboarding is forward-only; no backfill is allowed during enablement",
          },
        };
      }

      const readinessFailures = evaluateReadiness(request.readiness);
      if (readinessFailures.length > 0) {
        return {
          ok: false,
          status: 422,
          error: {
            code: "INGEST_SOURCE_NOT_READY",
            message:
              "source readiness gates failed (parse>=99%, schema>=98%, transport>=99%, trailing_window=15m, samples>=500)",
            details: {
              failures: readinessFailures,
            },
          },
        };
      }

      const tenantState = await dependencies.resolveTenantState(request.tenantId);
      try {
        assertTenantWritable(request.tenantId, tenantState);
      } catch (error) {
        if (error instanceof TenantWriteBlockedError) {
          return toWriteBlockedResponse(error);
        }
        throw error;
      }

      const now = dependencies.now?.() ?? new Date().toISOString();
      const nextState: TenantSourceState = {
        tenantId: request.tenantId,
        sourceType: request.sourceType,
        sourceId: request.sourceId,
        readiness: { ...request.readiness },
        enabled: true,
        enabledFrom: now,
        updatedAt: now,
      };

      return {
        ok: true,
        status: 201,
        data: dependencies.store.setTenantSourceState(nextState),
      };
    },

    getSourceState(request: TenantSourceKey): TenantSourceState | null {
      return dependencies.store.getTenantSourceState(request);
    },
  };
}

export { SOURCE_ENABLEMENT_THRESHOLDS };
