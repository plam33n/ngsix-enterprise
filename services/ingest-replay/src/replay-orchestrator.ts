import { IngestErrorCategory } from "../../../packages/ingest-contracts/src/ingest-error-codes";
import { ReplayJobStore, ReplayJobStatusTransitionError } from "./replay-job-store";
import { ReplayJob, ReplayScope } from "./replay-job";
import { ReplayDedupeStore, shouldReplayEvent } from "./replay-dedupe";

// parse/schema are manual-only replay categories.
const MANUAL_ONLY_CATEGORIES: IngestErrorCategory[] = ["parse", "schema"];
const TRANSIENT_CATEGORIES: IngestErrorCategory[] = ["enrichment", "transport"];

// 30 minute transient replay window.
export const TRANSIENT_REPLAY_WINDOW_MINUTES = 30 as const;
const TRANSIENT_REPLAY_WINDOW_MS = TRANSIENT_REPLAY_WINDOW_MINUTES * 60 * 1000;

// default bounded concurrency: global limit 2, tenant limit 1.
export const DEFAULT_GLOBAL_REPLAY_LIMIT = 2 as const;
export const DEFAULT_TENANT_REPLAY_LIMIT = 1 as const;

export interface ReplayFailedEvent {
  eventId?: string | null;
  fingerprint?: string | null;
  failedAt: string;
  errorCategory: IngestErrorCategory;
  payload: Record<string, unknown>;
}

export interface ReplayEventReader {
  readFailedEvents(scope: ReplayScope): Promise<ReadonlyArray<ReplayFailedEvent>> | ReadonlyArray<ReplayFailedEvent>;
}

export interface ReplayEventReprocessor {
  reprocess(
    event: ReplayFailedEvent,
    context: {
      jobId: string;
      writeMode: "create_only";
    },
  ): Promise<void> | void;
}

export interface ReplayConcurrencyLimits {
  globalConcurrentJobs?: number;
  tenantConcurrentJobs?: number;
}

export interface ReplayOrchestratorDependencies {
  jobStore: ReplayJobStore;
  dedupeStore: ReplayDedupeStore;
  reader: ReplayEventReader;
  reprocessor: ReplayEventReprocessor;
  limits?: ReplayConcurrencyLimits;
  now?: () => string;
  jobIdFactory?: () => string;
}

export interface ReplayOrchestrator {
  startReplay(scope: ReplayScope): Promise<ReplayJob>;
  pauseReplay(jobId: string): ReplayJob;
  resumeReplay(jobId: string): Promise<ReplayJob>;
  getReplayStatus(jobId: string): ReplayJob;
}

interface ReplayRuntimeState {
  events: ReplayFailedEvent[];
  nextIndex: number;
  running: Promise<void> | null;
}

export class ReplayConcurrencyLimitError extends Error {
  readonly code = "INGEST_REPLAY_CONCURRENCY_LIMIT_EXCEEDED";

  constructor(message: string) {
    super(message);
    this.name = "ReplayConcurrencyLimitError";
  }
}

export class ReplayJobStateError extends Error {
  readonly code = "INGEST_REPLAY_INVALID_JOB_STATE";

  constructor(jobId: string, expected: string, actual: string) {
    super(`replay job ${jobId} expected state ${expected}, got ${actual}`);
    this.name = "ReplayJobStateError";
  }
}

function isManualOnlyCategory(category: IngestErrorCategory): boolean {
  return MANUAL_ONLY_CATEGORIES.includes(category);
}

function isWithinTransientReplayWindow(failedAt: string, now: string): boolean {
  const failedAtMs = Date.parse(failedAt);
  const nowMs = Date.parse(now);
  if (Number.isNaN(failedAtMs) || Number.isNaN(nowMs)) {
    return false;
  }
  return nowMs - failedAtMs <= TRANSIENT_REPLAY_WINDOW_MS;
}

function createDefaultJobIdFactory(): () => string {
  return () => `replay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createReplayOrchestrator(
  dependencies: ReplayOrchestratorDependencies,
): ReplayOrchestrator {
  const now = dependencies.now ?? (() => new Date().toISOString());
  const jobIdFactory = dependencies.jobIdFactory ?? createDefaultJobIdFactory();
  const globalLimit = dependencies.limits?.globalConcurrentJobs ?? DEFAULT_GLOBAL_REPLAY_LIMIT;
  const tenantLimit = dependencies.limits?.tenantConcurrentJobs ?? DEFAULT_TENANT_REPLAY_LIMIT;
  const runtimes = new Map<string, ReplayRuntimeState>();

  function assertConcurrencyCapacity(tenantId: string): void {
    const activeGlobal = dependencies.jobStore.countByStatus("running");
    if (activeGlobal >= globalLimit) {
      throw new ReplayConcurrencyLimitError(
        `global replay concurrency limit exceeded (global=${globalLimit})`,
      );
    }

    const activeTenant = dependencies.jobStore.countRunningJobsByTenant(tenantId);
    if (activeTenant >= tenantLimit) {
      throw new ReplayConcurrencyLimitError(
        `tenant replay concurrency limit exceeded (tenant=${tenantLimit})`,
      );
    }
  }

  async function runReplay(jobId: string): Promise<void> {
    const runtime = runtimes.get(jobId);
    const job = dependencies.jobStore.getJob(jobId);
    if (!runtime || !job) {
      return;
    }

    try {
      while (runtime.nextIndex < runtime.events.length) {
        const currentJob = dependencies.jobStore.getJob(jobId);
        if (!currentJob || currentJob.status !== "running") {
          return;
        }

        const event = runtime.events[runtime.nextIndex];
        runtime.nextIndex += 1;
        dependencies.jobStore.incrementCounters(jobId, { read: 1 }, now());

        // parse/schema are manual-only recovery and never auto-replayed.
        if (isManualOnlyCategory(event.errorCategory)) {
          dependencies.jobStore.incrementCounters(jobId, { failed: 1 }, now());
          continue;
        }

        if (
          TRANSIENT_CATEGORIES.includes(event.errorCategory) &&
          !isWithinTransientReplayWindow(event.failedAt, now())
        ) {
          dependencies.jobStore.incrementCounters(jobId, { failed: 1 }, now());
          continue;
        }

        const dedupeDecision = shouldReplayEvent(
          {
            tenantId: currentJob.scope.tenantId,
            sourceType: currentJob.scope.sourceType,
            eventId: event.eventId,
            fingerprint: event.fingerprint,
          },
          dependencies.dedupeStore,
          now(),
        );

        if (!dedupeDecision.shouldReplay) {
          dependencies.jobStore.incrementCounters(jobId, { deduplicated: 1 }, now());
          continue;
        }

        try {
          await dependencies.reprocessor.reprocess(event, {
            jobId,
            writeMode: "create_only",
          });
          dependencies.dedupeStore.recordReplay(
            {
              tenantId: currentJob.scope.tenantId,
              sourceType: currentJob.scope.sourceType,
              eventId: event.eventId,
              fingerprint: event.fingerprint,
            },
            now(),
          );
          dependencies.jobStore.incrementCounters(jobId, { reprocessed: 1 }, now());
        } catch {
          dependencies.jobStore.incrementCounters(jobId, { failed: 1 }, now());
        }
      }

      const endState = dependencies.jobStore.getJob(jobId);
      if (endState?.status === "running") {
        dependencies.jobStore.transitionJob(jobId, "completed", now());
      }
    } catch (error) {
      const endState = dependencies.jobStore.getJob(jobId);
      if (endState?.status === "running") {
        dependencies.jobStore.transitionJob(
          jobId,
          "failed",
          now(),
          error instanceof Error ? error.message : "replay failed unexpectedly",
        );
      }
    } finally {
      const state = runtimes.get(jobId);
      if (state) {
        state.running = null;
      }
    }
  }

  function launchReplay(jobId: string): void {
    const runtime = runtimes.get(jobId);
    if (!runtime || runtime.running) {
      return;
    }
    runtime.running = runReplay(jobId);
  }

  return {
    async startReplay(scope: ReplayScope): Promise<ReplayJob> {
      assertConcurrencyCapacity(scope.tenantId);

      const createdAt = now();
      const jobId = jobIdFactory();
      dependencies.jobStore.createJob({
        jobId,
        scope,
        createdAt,
      });
      dependencies.jobStore.transitionJob(jobId, "running", createdAt);

      const events = await dependencies.reader.readFailedEvents(scope);
      runtimes.set(jobId, {
        events: [...events],
        nextIndex: 0,
        running: null,
      });
      launchReplay(jobId);

      return dependencies.jobStore.getJob(jobId) as ReplayJob;
    },

    pauseReplay(jobId: string): ReplayJob {
      return dependencies.jobStore.transitionJob(jobId, "paused", now());
    },

    async resumeReplay(jobId: string): Promise<ReplayJob> {
      const job = dependencies.jobStore.getJob(jobId);
      if (!job) {
        throw new Error(`replay job ${jobId} was not found`);
      }
      if (job.status !== "paused") {
        throw new ReplayJobStateError(jobId, "paused", job.status);
      }

      assertConcurrencyCapacity(job.scope.tenantId);

      const resumed = dependencies.jobStore.transitionJob(jobId, "running", now());
      launchReplay(jobId);
      return resumed;
    },

    getReplayStatus(jobId: string): ReplayJob {
      const job = dependencies.jobStore.getJob(jobId);
      if (!job) {
        throw new Error(`replay job ${jobId} was not found`);
      }
      return job;
    },
  };
}

export { ReplayJobStatusTransitionError };
