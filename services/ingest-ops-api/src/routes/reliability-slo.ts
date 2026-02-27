import { rollupIngestSloWindows, type IngestSloWindow, type IngestSloWindowCounters } from "../slo/window-rollup";

export interface ReliabilitySloRequest {
  tenantId: string;
  sourceType: string;
  sourceId: string;
  windows?: IngestSloWindow[];
}

export interface ReliabilitySloReadModel {
  getWindowCounters(
    request: Omit<ReliabilitySloRequest, "windows">,
  ): IngestSloWindowCounters | null;
}

export interface ReliabilitySloRoutes {
  getReliabilitySlo(request: ReliabilitySloRequest): ReliabilitySloResponse;
}

interface ReliabilitySloSuccess {
  ok: true;
  status: 200;
  data: {
    tenantId: string;
    sourceType: string;
    sourceId: string;
    windows: ReturnType<typeof rollupIngestSloWindows>;
  };
}

interface ReliabilitySloFailure {
  ok: false;
  status: 400 | 404;
  error: {
    code: "INGEST_SLO_INVALID_WINDOW" | "INGEST_SLO_NOT_FOUND";
    message: string;
    tenantId: string;
    sourceType: string;
    sourceId: string;
    details?: {
      windows: string[];
      allowed: IngestSloWindow[];
    };
  };
}

export type ReliabilitySloResponse = ReliabilitySloSuccess | ReliabilitySloFailure;

const ALLOWED_WINDOWS: IngestSloWindow[] = ["1m", "5m", "1h"];

function getInvalidWindows(windows: string[]): string[] {
  return windows.filter((window) => !ALLOWED_WINDOWS.includes(window as IngestSloWindow));
}

export function registerReliabilitySloRoutes(dependencies: {
  readModel: ReliabilitySloReadModel;
}): ReliabilitySloRoutes {
  return {
    getReliabilitySlo(request) {
      const requestedWindows = request.windows ?? ALLOWED_WINDOWS;
      const invalidWindows = getInvalidWindows(requestedWindows);
      if (invalidWindows.length > 0) {
        return {
          ok: false,
          status: 400,
          error: {
            code: "INGEST_SLO_INVALID_WINDOW",
            message: "requested windows must be fixed values from 1m, 5m, 1h",
            tenantId: request.tenantId,
            sourceType: request.sourceType,
            sourceId: request.sourceId,
            details: {
              windows: invalidWindows,
              allowed: ALLOWED_WINDOWS,
            },
          },
        };
      }

      const counters = dependencies.readModel.getWindowCounters({
        tenantId: request.tenantId,
        sourceType: request.sourceType,
        sourceId: request.sourceId,
      });

      if (!counters) {
        return {
          ok: false,
          status: 404,
          error: {
            code: "INGEST_SLO_NOT_FOUND",
            message: "ingest reliability metrics are not available for the requested tenant/source identity",
            tenantId: request.tenantId,
            sourceType: request.sourceType,
            sourceId: request.sourceId,
          },
        };
      }

      const rolled = rollupIngestSloWindows(request, counters);
      const filtered = requestedWindows.reduce(
        (acc, window) => {
          acc[window] = rolled[window];
          return acc;
        },
        {} as ReturnType<typeof rollupIngestSloWindows>,
      );

      return {
        ok: true,
        status: 200,
        data: {
          tenantId: request.tenantId,
          sourceType: request.sourceType,
          sourceId: request.sourceId,
          windows: filtered,
        },
      };
    },
  };
}
