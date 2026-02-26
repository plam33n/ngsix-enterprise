import {
  createReplayJob,
  CreateReplayJobInput,
  ReplayJob,
  ReplayJobStatus,
  ReplayProgressCounters,
} from "./replay-job";

const VALID_TRANSITIONS: Record<ReplayJobStatus, ReplayJobStatus[]> = {
  queued: ["running", "failed"],
  running: ["paused", "completed", "failed"],
  paused: ["running", "failed"],
  completed: [],
  failed: [],
};

type CounterKey = keyof ReplayProgressCounters;

const COUNTER_KEYS: CounterKey[] = ["read", "reprocessed", "failed", "deduplicated"];

export class ReplayJobNotFoundError extends Error {
  readonly code = "INGEST_REPLAY_JOB_NOT_FOUND";

  constructor(jobId: string) {
    super(`replay job ${jobId} was not found`);
    this.name = "ReplayJobNotFoundError";
  }
}

export class ReplayJobStatusTransitionError extends Error {
  readonly code = "INGEST_REPLAY_INVALID_STATUS_TRANSITION";

  constructor(jobId: string, from: ReplayJobStatus, to: ReplayJobStatus) {
    super(`cannot transition replay job ${jobId} from ${from} to ${to}`);
    this.name = "ReplayJobStatusTransitionError";
  }
}

function cloneJob(job: ReplayJob): ReplayJob {
  return {
    ...job,
    scope: { ...job.scope },
    counters: { ...job.counters },
  };
}

function assertValidDelta(
  delta: Partial<ReplayProgressCounters>,
  key: CounterKey,
): number {
  const value = delta[key] ?? 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${key} counter increments must be non-negative integers`);
  }
  return value;
}

export interface ReplayJobStore {
  createJob(input: CreateReplayJobInput): ReplayJob;
  getJob(jobId: string): ReplayJob | null;
  listJobs(): ReplayJob[];
  listJobsByStatus(status: ReplayJobStatus): ReplayJob[];
  countByStatus(status: ReplayJobStatus): number;
  countRunningJobsByTenant(tenantId: string): number;
  transitionJob(jobId: string, status: ReplayJobStatus, updatedAt: string, failureReason?: string): ReplayJob;
  incrementCounters(
    jobId: string,
    delta: Partial<ReplayProgressCounters>,
    updatedAt: string,
  ): ReplayJob;
}

export class InMemoryReplayJobStore implements ReplayJobStore {
  private readonly jobs = new Map<string, ReplayJob>();

  createJob(input: CreateReplayJobInput): ReplayJob {
    const next = createReplayJob(input);
    this.jobs.set(next.jobId, cloneJob(next));
    return cloneJob(next);
  }

  getJob(jobId: string): ReplayJob | null {
    const job = this.jobs.get(jobId);
    return job ? cloneJob(job) : null;
  }

  listJobs(): ReplayJob[] {
    return [...this.jobs.values()].map((job) => cloneJob(job));
  }

  listJobsByStatus(status: ReplayJobStatus): ReplayJob[] {
    return this.listJobs().filter((job) => job.status === status);
  }

  countByStatus(status: ReplayJobStatus): number {
    return this.listJobsByStatus(status).length;
  }

  countRunningJobsByTenant(tenantId: string): number {
    return this.listJobs().filter((job) => job.status === "running" && job.scope.tenantId === tenantId).length;
  }

  transitionJob(
    jobId: string,
    status: ReplayJobStatus,
    updatedAt: string,
    failureReason?: string,
  ): ReplayJob {
    const current = this.jobs.get(jobId);
    if (!current) {
      throw new ReplayJobNotFoundError(jobId);
    }

    if (!VALID_TRANSITIONS[current.status].includes(status)) {
      throw new ReplayJobStatusTransitionError(jobId, current.status, status);
    }

    const next: ReplayJob = {
      ...current,
      status,
      updatedAt,
      startedAt:
        current.startedAt ?? (status === "running" ? updatedAt : current.startedAt),
      completedAt:
        status === "completed" || status === "failed" ? updatedAt : current.completedAt,
      failureReason: status === "failed" ? failureReason ?? current.failureReason : null,
    };

    this.jobs.set(jobId, next);
    return cloneJob(next);
  }

  incrementCounters(
    jobId: string,
    delta: Partial<ReplayProgressCounters>,
    updatedAt: string,
  ): ReplayJob {
    const current = this.jobs.get(jobId);
    if (!current) {
      throw new ReplayJobNotFoundError(jobId);
    }

    const nextCounters: ReplayProgressCounters = { ...current.counters };
    for (const key of COUNTER_KEYS) {
      nextCounters[key] += assertValidDelta(delta, key);
    }

    const next: ReplayJob = {
      ...current,
      counters: nextCounters,
      updatedAt,
    };
    this.jobs.set(jobId, next);
    return cloneJob(next);
  }
}
