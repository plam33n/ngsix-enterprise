import { IngestSourceType } from "../../../packages/ingest-contracts/src/source-types";

export const REPLAY_MAX_WINDOW_HOURS = 72 as const;
export const REPLAY_MAX_WINDOW_MS = REPLAY_MAX_WINDOW_HOURS * 60 * 60 * 1000;

export const REPLAY_JOB_STATUSES = [
  "queued",
  "running",
  "paused",
  "completed",
  "failed",
] as const;

export type ReplayJobStatus = (typeof REPLAY_JOB_STATUSES)[number];

export interface ReplayScope {
  tenantId: string;
  sourceType: IngestSourceType;
  from: string;
  to: string;
}

export interface ReplayProgressCounters {
  read: number;
  reprocessed: number;
  failed: number;
  deduplicated: number;
}

export interface ReplayJob {
  jobId: string;
  scope: ReplayScope;
  status: ReplayJobStatus;
  counters: ReplayProgressCounters;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  failureReason: string | null;
}

export interface CreateReplayJobInput {
  jobId: string;
  scope: ReplayScope;
  createdAt: string;
}

export class ReplayScopeValidationError extends Error {
  readonly code = "INGEST_REPLAY_INVALID_SCOPE";

  constructor(message: string) {
    super(message);
    this.name = "ReplayScopeValidationError";
  }
}

export class ReplayScopeWindowExceededError extends ReplayScopeValidationError {
  override readonly code = "INGEST_REPLAY_SCOPE_WINDOW_EXCEEDED";

  constructor(windowHours: number) {
    super(`replay window exceeds ${windowHours} hours`);
    this.name = "ReplayScopeWindowExceededError";
  }
}

export class ReplayScopeTimestampError extends ReplayScopeValidationError {
  override readonly code = "INGEST_REPLAY_INVALID_SCOPE_TIMESTAMP";

  constructor(message: string) {
    super(message);
    this.name = "ReplayScopeTimestampError";
  }
}

export function createReplayProgressCounters(): ReplayProgressCounters {
  return {
    read: 0,
    reprocessed: 0,
    failed: 0,
    deduplicated: 0,
  };
}

function assertNonEmpty(value: string, fieldName: string): void {
  if (!value.trim()) {
    throw new ReplayScopeValidationError(`${fieldName} is required`);
  }
}

export function validateReplayScope(scope: ReplayScope): void {
  assertNonEmpty(scope.tenantId, "tenantId");
  assertNonEmpty(scope.sourceType, "sourceType");

  const fromMs = Date.parse(scope.from);
  const toMs = Date.parse(scope.to);

  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    throw new ReplayScopeTimestampError("scope from/to must be valid ISO-8601 timestamps");
  }

  if (toMs < fromMs) {
    throw new ReplayScopeTimestampError("scope to timestamp must be after scope from timestamp");
  }

  if (toMs - fromMs > REPLAY_MAX_WINDOW_MS) {
    throw new ReplayScopeWindowExceededError(REPLAY_MAX_WINDOW_HOURS);
  }
}

export function createReplayJob(input: CreateReplayJobInput): ReplayJob {
  validateReplayScope(input.scope);
  return {
    jobId: input.jobId,
    scope: {
      tenantId: input.scope.tenantId,
      sourceType: input.scope.sourceType,
      from: input.scope.from,
      to: input.scope.to,
    },
    status: "queued",
    counters: createReplayProgressCounters(),
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    startedAt: null,
    completedAt: null,
    failureReason: null,
  };
}
