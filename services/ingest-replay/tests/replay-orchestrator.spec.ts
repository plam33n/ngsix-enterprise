import { describe, expect, it, vi } from "vitest";

import { InMemoryReplayDedupeStore } from "../src/replay-dedupe";
import {
  createReplayOrchestrator,
  ReplayConcurrencyLimitError,
  ReplayEventReprocessor,
  ReplayFailedEvent,
} from "../src/replay-orchestrator";
import { InMemoryReplayJobStore } from "../src/replay-job-store";

function createClock(startIso: string): { now: () => string; advanceMinutes: (minutes: number) => void } {
  let nowMs = Date.parse(startIso);
  return {
    now: () => new Date(nowMs).toISOString(),
    advanceMinutes(minutes: number) {
      nowMs += minutes * 60 * 1000;
    },
  };
}

async function waitForTerminalStatus(
  orchestrator: ReturnType<typeof createReplayOrchestrator>,
  jobId: string,
): Promise<"completed" | "failed"> {
  const timeoutMs = 1_000;
  const start = Date.now();

  for (;;) {
    const status = orchestrator.getReplayStatus(jobId).status;
    if (status === "completed" || status === "failed") {
      return status;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timed out waiting for terminal status on replay job ${jobId}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function sampleScope(tenantId = "tenant-1") {
  return {
    tenantId,
    sourceType: "syslog" as const,
    from: "2026-02-26T00:00:00.000Z",
    to: "2026-02-26T02:00:00.000Z",
  };
}

describe("replay orchestrator", () => {
  it("supports pause and resume while preserving counters", async () => {
    const clock = createClock("2026-02-26T22:30:00.000Z");
    const jobStore = new InMemoryReplayJobStore();
    const dedupeStore = new InMemoryReplayDedupeStore();

    let releaseFirstReplay: (() => void) | null = null;
    const firstReplayBlocked = new Promise<void>((resolve) => {
      releaseFirstReplay = resolve;
    });

    let callCount = 0;
    const reprocessor: ReplayEventReprocessor = {
      async reprocess() {
        callCount += 1;
        if (callCount === 1) {
          await firstReplayBlocked;
        }
      },
    };

    const events: ReplayFailedEvent[] = [
      {
        eventId: "evt-1",
        fingerprint: "fp-1",
        failedAt: "2026-02-26T22:25:00.000Z",
        errorCategory: "transport",
        payload: { id: 1 },
      },
      {
        eventId: "evt-2",
        fingerprint: "fp-2",
        failedAt: "2026-02-26T22:26:00.000Z",
        errorCategory: "transport",
        payload: { id: 2 },
      },
    ];

    const orchestrator = createReplayOrchestrator({
      now: clock.now,
      jobStore,
      dedupeStore,
      reader: {
        readFailedEvents: () => events,
      },
      reprocessor,
    });

    const started = await orchestrator.startReplay(sampleScope());
    const paused = orchestrator.pauseReplay(started.jobId);
    expect(paused.status).toBe("paused");

    releaseFirstReplay?.();
    await new Promise((resolve) => setTimeout(resolve, 10));

    const resumed = await orchestrator.resumeReplay(started.jobId);
    expect(resumed.status).toBe("running");

    await waitForTerminalStatus(orchestrator, started.jobId);
    const completed = orchestrator.getReplayStatus(started.jobId);

    expect(completed.status).toBe("completed");
    expect(completed.counters).toMatchObject({
      read: 2,
      reprocessed: 2,
      failed: 0,
      deduplicated: 0,
    });
  });

  it("enforces global and tenant replay concurrency limits", async () => {
    const clock = createClock("2026-02-26T22:40:00.000Z");
    const jobStore = new InMemoryReplayJobStore();
    const dedupeStore = new InMemoryReplayDedupeStore();

    const blocked = new Promise<void>(() => {
      // Keep running jobs active to assert concurrency checks.
    });

    const orchestrator = createReplayOrchestrator({
      now: clock.now,
      jobStore,
      dedupeStore,
      limits: {
        globalConcurrentJobs: 2,
        tenantConcurrentJobs: 1,
      },
      reader: {
        readFailedEvents: () => [
          {
            eventId: "evt-running",
            fingerprint: "fp-running",
            failedAt: "2026-02-26T22:35:00.000Z",
            errorCategory: "transport",
            payload: {},
          },
        ],
      },
      reprocessor: {
        reprocess: async () => blocked,
      },
    });

    await orchestrator.startReplay(sampleScope("tenant-1"));

    await expect(async () => orchestrator.startReplay(sampleScope("tenant-1"))).rejects.toBeInstanceOf(
      ReplayConcurrencyLimitError,
    );

    await orchestrator.startReplay(sampleScope("tenant-2"));

    await expect(async () => orchestrator.startReplay(sampleScope("tenant-3"))).rejects.toBeInstanceOf(
      ReplayConcurrencyLimitError,
    );
  });

  it("applies manual-only, 30-minute transient, and dedupe policy branches", async () => {
    const clock = createClock("2026-02-26T23:00:00.000Z");
    const jobStore = new InMemoryReplayJobStore();
    const dedupeStore = new InMemoryReplayDedupeStore();

    dedupeStore.recordReplay(
      {
        tenantId: "tenant-1",
        sourceType: "syslog",
        eventId: "evt-duplicate",
        fingerprint: "fp-duplicate",
      },
      "2026-02-25T23:00:00.000Z",
    );

    const reprocessor = vi.fn().mockResolvedValue(undefined);

    const orchestrator = createReplayOrchestrator({
      now: clock.now,
      jobStore,
      dedupeStore,
      reader: {
        readFailedEvents: () => [
          {
            eventId: "evt-manual",
            fingerprint: "fp-manual",
            failedAt: "2026-02-26T22:55:00.000Z",
            errorCategory: "parse",
            payload: {},
          },
          {
            eventId: "evt-expired",
            fingerprint: "fp-expired",
            failedAt: "2026-02-26T22:20:00.000Z",
            errorCategory: "transport",
            payload: {},
          },
          {
            eventId: "evt-duplicate",
            fingerprint: "fp-duplicate",
            failedAt: "2026-02-26T22:50:00.000Z",
            errorCategory: "enrichment",
            payload: {},
          },
          {
            eventId: "evt-replay",
            fingerprint: "fp-replay",
            failedAt: "2026-02-26T22:56:00.000Z",
            errorCategory: "transport",
            payload: {},
          },
          {
            failedAt: "2026-02-26T22:57:00.000Z",
            errorCategory: "transport",
            payload: {},
          },
        ],
      },
      reprocessor: {
        reprocess: reprocessor,
      },
    });

    const started = await orchestrator.startReplay(sampleScope());
    await waitForTerminalStatus(orchestrator, started.jobId);
    const status = orchestrator.getReplayStatus(started.jobId);

    expect(status.status).toBe("completed");
    expect(status.counters).toMatchObject({
      read: 5,
      reprocessed: 1,
      failed: 2,
      deduplicated: 2,
    });
    expect(reprocessor).toHaveBeenCalledTimes(1);
    expect(reprocessor).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "evt-replay",
      }),
      expect.objectContaining({
        writeMode: "create_only",
      }),
    );
  });
});
