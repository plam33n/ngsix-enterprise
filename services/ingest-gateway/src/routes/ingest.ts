import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";
import { SourceAttributedRawEnvelope } from "../../../../packages/ingest-contracts/src/source-envelope";
import { IngestSourceType } from "../../../../packages/ingest-contracts/src/source-types";
import { SourceOnboardingStore } from "../source-onboarding-store";

export interface IngestWriteRequest {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  payload: Record<string, unknown>;
  parserVersionHint?: string;
  receivedAt?: string;
}

export type ResolveTenantState = (
  tenantId: string,
) => TenantLifecycleState | Promise<TenantLifecycleState>;

export type IngestWriteHandler<T> = (envelope: SourceAttributedRawEnvelope) => T | Promise<T>;

export interface IngestRouteDependencies {
  resolveTenantState: ResolveTenantState;
  sourceOnboardingStore: Pick<SourceOnboardingStore, "getTenantSourceState">;
  now?: () => string;
}

export interface IngestRouteSuccess<T = unknown> {
  ok: true;
  status: 202;
  tenantId: string;
  envelope: SourceAttributedRawEnvelope;
  data: T;
}

export interface IngestRouteError {
  ok: false;
  status: 400 | 403 | 409;
  error: {
    code:
      | "TENANT_WRITE_BLOCKED"
      | "INGEST_SOURCE_NOT_ENABLED"
      | "INGEST_SOURCE_BEFORE_ENABLEMENT"
      | "INGEST_INVALID_RECEIVED_AT";
    message: string;
    tenantId: string;
    state?: "suspended" | "archived";
    sourceType?: IngestSourceType;
    sourceId?: string;
    enabledFrom?: string;
    receivedAt?: string;
  };
}

export type IngestRouteResult<T = unknown> = IngestRouteSuccess<T> | IngestRouteError;

export interface IngestRoutes {
  acceptIngest<T>(
    request: IngestWriteRequest,
    acceptWrite: IngestWriteHandler<T>,
  ): Promise<IngestRouteResult<T>>;
}

function toWriteBlockedResponse(error: TenantWriteBlockedError): IngestRouteError {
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

function toSourceNotEnabledResponse(request: IngestWriteRequest): IngestRouteError {
  return {
    ok: false,
    status: 403,
    error: {
      code: "INGEST_SOURCE_NOT_ENABLED",
      message: "source must be tenant-enabled before ingest is accepted",
      tenantId: request.tenantId,
      sourceType: request.sourceType,
      sourceId: request.sourceId,
    },
  };
}

function toBeforeEnablementResponse(
  request: IngestWriteRequest,
  enabledFrom: string,
  receivedAt: string,
): IngestRouteError {
  return {
    ok: false,
    status: 409,
    error: {
      code: "INGEST_SOURCE_BEFORE_ENABLEMENT",
      message: "source onboarding is forward-only and cannot accept pre-enable events",
      tenantId: request.tenantId,
      sourceType: request.sourceType,
      sourceId: request.sourceId,
      enabledFrom,
      receivedAt,
    },
  };
}

function toInvalidReceivedAtResponse(request: IngestWriteRequest, receivedAt: string): IngestRouteError {
  return {
    ok: false,
    status: 400,
    error: {
      code: "INGEST_INVALID_RECEIVED_AT",
      message: "receivedAt must be an ISO-8601 timestamp",
      tenantId: request.tenantId,
      sourceType: request.sourceType,
      sourceId: request.sourceId,
      receivedAt,
    },
  };
}

export function registerIngestRoutes(dependencies: IngestRouteDependencies): IngestRoutes {
  return {
    async acceptIngest<T>(
      request: IngestWriteRequest,
      acceptWrite: IngestWriteHandler<T>,
    ): Promise<IngestRouteResult<T>> {
      const state = await dependencies.resolveTenantState(request.tenantId);

      try {
        assertTenantWritable(request.tenantId, state);
      } catch (error) {
        if (error instanceof TenantWriteBlockedError) {
          return toWriteBlockedResponse(error);
        }
        throw error;
      }

      const sourceState = dependencies.sourceOnboardingStore.getTenantSourceState({
        tenantId: request.tenantId,
        sourceType: request.sourceType,
        sourceId: request.sourceId,
      });

      if (!sourceState || !sourceState.enabled || sourceState.enabledFrom === null) {
        return toSourceNotEnabledResponse(request);
      }

      const receivedAt = request.receivedAt ?? dependencies.now?.() ?? new Date().toISOString();
      const receivedAtMs = Date.parse(receivedAt);
      if (Number.isNaN(receivedAtMs)) {
        return toInvalidReceivedAtResponse(request, receivedAt);
      }

      const enabledFromMs = Date.parse(sourceState.enabledFrom);
      if (!Number.isNaN(enabledFromMs) && receivedAtMs < enabledFromMs) {
        return toBeforeEnablementResponse(request, sourceState.enabledFrom, receivedAt);
      }

      const envelope: SourceAttributedRawEnvelope = {
        tenantId: request.tenantId,
        sourceType: request.sourceType,
        sourceId: request.sourceId,
        receivedAt,
        rawPayload: { ...request.payload },
        parserVersionHint: request.parserVersionHint,
      };

      const data = await acceptWrite(envelope);
      return {
        ok: true,
        status: 202,
        tenantId: request.tenantId,
        envelope,
        data,
      };
    },
  };
}
