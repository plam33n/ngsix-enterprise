import type { IngestSourceType } from "../../../../packages/ingest-contracts/src/source-types";
import type {
  SourceKey,
  SourceQualityAlert,
  SourceQualitySnapshot,
} from "../../../ingest-normalizer/src/source-quality-monitor";

export interface SourceQualityRequest extends SourceKey {}

export interface SourceQualityResponse {
  ok: true;
  status: 200;
  data: {
    snapshot: SourceQualitySnapshot;
    alert: SourceQualityAlert | null;
  };
}

export interface SourceQualityNotFoundResponse {
  ok: false;
  status: 404;
  error: {
    code: "INGEST_SOURCE_QUALITY_NOT_FOUND";
    message: string;
    tenantId: string;
    sourceType: IngestSourceType;
    sourceId: string;
  };
}

export type SourceQualityRouteResponse = SourceQualityResponse | SourceQualityNotFoundResponse;

export interface SourceQualityRoutes {
  getSourceQuality(request: SourceQualityRequest): SourceQualityRouteResponse;
}

export interface SourceQualityRouteDependencies {
  monitor: Pick<SourceQualityMonitorReadModel, "getSourceSnapshot" | "getLatestAlert">;
}

interface SourceQualityMonitorReadModel {
  getSourceSnapshot(source: SourceKey): SourceQualitySnapshot | null;
  getLatestAlert(source: SourceKey): SourceQualityAlert | null;
}

function toNotFoundResponse(request: SourceQualityRequest): SourceQualityNotFoundResponse {
  return {
    ok: false,
    status: 404,
    error: {
      code: "INGEST_SOURCE_QUALITY_NOT_FOUND",
      message: "source quality metrics are not available for the requested tenant/source identity",
      tenantId: request.tenantId,
      sourceType: request.sourceType,
      sourceId: request.sourceId,
    },
  };
}

export function registerSourceQualityRoutes(
  dependencies: SourceQualityRouteDependencies,
): SourceQualityRoutes {
  return {
    getSourceQuality(request) {
      const snapshot = dependencies.monitor.getSourceSnapshot(request);
      if (!snapshot) {
        return toNotFoundResponse(request);
      }

      return {
        ok: true,
        status: 200,
        data: {
          snapshot,
          alert: dependencies.monitor.getLatestAlert(request),
        },
      };
    },
  };
}
