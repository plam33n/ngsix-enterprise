import { IngestSourceType } from "../../../../packages/ingest-contracts/src/source-types";
import { ReplayScopeValidationError, ReplayScopeWindowExceededError } from "../../../ingest-replay/src/replay-job";
import {
  createReplayOrchestrator,
  ReplayConcurrencyLimitError,
  ReplayJobStateError,
  ReplayOrchestrator,
  ReplayOrchestratorDependencies,
} from "../../../ingest-replay/src/replay-orchestrator";
import { ReplayJobNotFoundError, ReplayJobStatusTransitionError } from "../../../ingest-replay/src/replay-job-store";

export interface StartReplayRequest {
  tenantId: string;
  sourceType: IngestSourceType;
  from: string;
  to: string;
}

export interface ReplayJobRequest {
  jobId: string;
}

interface ReplayErrorPayload {
  code:
    | "INGEST_REPLAY_INVALID_SCOPE"
    | "INGEST_REPLAY_SCOPE_WINDOW_EXCEEDED"
    | "INGEST_REPLAY_CONCURRENCY_LIMIT_EXCEEDED"
    | "INGEST_REPLAY_JOB_NOT_FOUND"
    | "INGEST_REPLAY_INVALID_JOB_STATE"
    | "INGEST_REPLAY_INVALID_STATUS_TRANSITION";
  message: string;
}

interface ReplaySuccess<T> {
  ok: true;
  status: 200 | 202;
  data: T;
}

interface ReplayFailure {
  ok: false;
  status: 404 | 409 | 422;
  error: ReplayErrorPayload;
}

export type ReplayRouteResponse<T> = ReplaySuccess<T> | ReplayFailure;

export interface ReplayRoutes {
  startReplay(request: StartReplayRequest): Promise<ReplayRouteResponse<ReturnType<ReplayOrchestrator["getReplayStatus"]>>>;
  pauseReplay(request: ReplayJobRequest): ReplayRouteResponse<ReturnType<ReplayOrchestrator["getReplayStatus"]>>;
  resumeReplay(request: ReplayJobRequest): Promise<ReplayRouteResponse<ReturnType<ReplayOrchestrator["getReplayStatus"]>>>;
  getReplayStatus(request: ReplayJobRequest): ReplayRouteResponse<ReturnType<ReplayOrchestrator["getReplayStatus"]>>;
}

function mapReplayError(error: unknown): ReplayFailure {
  if (error instanceof ReplayScopeWindowExceededError) {
    return {
      ok: false,
      status: 422,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof ReplayScopeValidationError) {
    return {
      ok: false,
      status: 422,
      error: {
        code: "INGEST_REPLAY_INVALID_SCOPE",
        message: error.message,
      },
    };
  }

  if (error instanceof ReplayConcurrencyLimitError) {
    return {
      ok: false,
      status: 409,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof ReplayJobNotFoundError) {
    return {
      ok: false,
      status: 404,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof ReplayJobStateError) {
    return {
      ok: false,
      status: 409,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  if (error instanceof ReplayJobStatusTransitionError) {
    return {
      ok: false,
      status: 409,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }

  throw error;
}

export function registerReplayRoutes(orchestrator: ReplayOrchestrator): ReplayRoutes {
  return {
    async startReplay(request) {
      try {
        const job = await orchestrator.startReplay({
          tenantId: request.tenantId,
          sourceType: request.sourceType,
          from: request.from,
          to: request.to,
        });
        return {
          ok: true,
          status: 202,
          data: job,
        };
      } catch (error) {
        return mapReplayError(error);
      }
    },

    pauseReplay(request) {
      try {
        return {
          ok: true,
          status: 200,
          data: orchestrator.pauseReplay(request.jobId),
        };
      } catch (error) {
        return mapReplayError(error);
      }
    },

    async resumeReplay(request) {
      try {
        return {
          ok: true,
          status: 200,
          data: await orchestrator.resumeReplay(request.jobId),
        };
      } catch (error) {
        return mapReplayError(error);
      }
    },

    getReplayStatus(request) {
      try {
        return {
          ok: true,
          status: 200,
          data: orchestrator.getReplayStatus(request.jobId),
        };
      } catch (error) {
        return mapReplayError(error);
      }
    },
  };
}

export function registerReplayRoutesWithDependencies(
  dependencies: ReplayOrchestratorDependencies,
): ReplayRoutes {
  return registerReplayRoutes(createReplayOrchestrator(dependencies));
}
