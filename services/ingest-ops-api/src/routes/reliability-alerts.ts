import {
  applyAlertWindow,
  type AlertEvaluationWindow,
  type ReliabilityAlertSnapshot,
  type ReliabilityTransition,
} from "../slo/alert-state-machine";

export interface ReliabilityAlertsRequest {
  tenantId: string;
  sourceType: string;
  sourceId: string;
}

export interface ReliabilityAlertsReadModel {
  getCurrentAlertSnapshot(
    request: ReliabilityAlertsRequest,
  ): ReliabilityAlertSnapshot | null;
  getLatestWindow(request: ReliabilityAlertsRequest): AlertEvaluationWindow | null;
  saveSnapshot(request: ReliabilityAlertsRequest, snapshot: ReliabilityAlertSnapshot): void;
}

export interface ReliabilityAlertsResponse {
  ok: true;
  status: 200;
  data: {
    tenantId: string;
    sourceType: string;
    sourceId: string;
    state: ReliabilityAlertSnapshot["state"];
    counters: {
      consecutiveViolations: number;
      consecutiveHealthy: number;
    };
    lastViolatingWindows: string[];
    transition: ReliabilityTransition;
  };
}

export function registerReliabilityAlertsRoutes(dependencies: {
  readModel: ReliabilityAlertsReadModel;
}): {
  getReliabilityAlert(request: ReliabilityAlertsRequest): ReliabilityAlertsResponse;
} {
  return {
    getReliabilityAlert(request) {
      const previous =
        dependencies.readModel.getCurrentAlertSnapshot(request) ?? {
          state: "healthy",
          consecutiveViolations: 0,
          consecutiveHealthy: 0,
          lastViolatingWindows: [],
        };

      const latest = dependencies.readModel.getLatestWindow(request) ?? {
        window: "unknown",
        status: "insufficient_data",
        reason: "missing_window_data",
      };
      const result = applyAlertWindow(previous, latest);
      dependencies.readModel.saveSnapshot(request, result.snapshot);

      return {
        ok: true,
        status: 200,
        data: {
          tenantId: request.tenantId,
          sourceType: request.sourceType,
          sourceId: request.sourceId,
          state: result.snapshot.state,
          counters: {
            consecutiveViolations: result.snapshot.consecutiveViolations,
            consecutiveHealthy: result.snapshot.consecutiveHealthy,
          },
          lastViolatingWindows: result.snapshot.lastViolatingWindows,
          transition: result.transition,
        },
      };
    },
  };
}
