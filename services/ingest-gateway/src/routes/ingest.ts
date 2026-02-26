import { TenantLifecycleState } from "../../../../packages/tenancy-model/src/tenant";
import {
  assertTenantWritable,
  TenantWriteBlockedError,
} from "../../../../packages/tenancy-model/src/tenant-write-guard";

export interface IngestWriteRequest {
  tenantId: string;
  payload: Record<string, unknown>;
}

export type ResolveTenantState = (
  tenantId: string,
) => TenantLifecycleState | Promise<TenantLifecycleState>;

export type IngestWriteHandler<T> = (request: IngestWriteRequest) => T | Promise<T>;

export interface IngestRouteDependencies {
  resolveTenantState: ResolveTenantState;
}

export interface IngestRouteSuccess<T = unknown> {
  ok: true;
  status: 202;
  tenantId: string;
  data: T;
}

export interface IngestRouteError {
  ok: false;
  status: 403;
  error: {
    code: "TENANT_WRITE_BLOCKED";
    message: string;
    tenantId: string;
    state: "suspended" | "archived";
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

      const data = await acceptWrite(request);
      return {
        ok: true,
        status: 202,
        tenantId: request.tenantId,
        data,
      };
    },
  };
}
