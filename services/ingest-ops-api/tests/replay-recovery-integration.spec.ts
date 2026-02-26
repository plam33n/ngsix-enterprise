import { describe, expect, it, vi } from "vitest";

import { InMemoryReplayDedupeStore } from "../../ingest-replay/src/replay-dedupe";
import { InMemoryReplayJobStore } from "../../ingest-replay/src/replay-job-store";
import {
  ReplayEventReprocessor,
  ReplayFailedEvent,
} from "../../ingest-replay/src/replay-orchestrator";
import { registerReplayRoutesWithDependencies } from "../src/routes/replay";

function createClock(startIso: string): { now: () => string; advanceMinutes: (minutes: number) => void } {
  let nowMs = Date.parse(startIso);
  return {
    now: () => new Date(nowMs).toISOString(),
    advanceMinutes(minutes: number) {
      nowMs += minutes * 60 * 1000;
    },
  };
}

describe("replay recovery integration", () => {
  it("rejects replay windows greater than 72 hours", async () => {
    const routes = registerReplayRoutesWithDependencies({
      now: () => "2026-02-26T23:30:00.000Z",
      jobStore: new InMemoryReplayJobStore(),
      dedupeStore: new InMemoryReplayDedupeStore(),
      reader: {
        readFailedEvents: () => [],
      },
      reprocessor: {
        reprocess: async () => undefined,
      },
      jobIdFactory: () => "job-window-check",
    });

    const response = await routes.startReplay({
      tenantId: "tenant-1",
      sourceType: "syslog",
      from: "2026-02-20T00:00:00.000Z",
      to: "2026-02-24T12:01:00.000Z",
    });

    expect(response).toMatchObject({
      ok: false,
      status: 422,
      error: {
        code: "INGEST_REPLAY_SCOPE_WINDOW_EXCEEDED",
      },
    });
  });

  it("replays DLQ events with parser/mapping fix simulation, dedupe safety, and pause/resume counters", async () => {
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
      "2026-02-26T22:00:00.000Z",
    );

    const dlqEvents: ReplayFailedEvent[] = [
      {
        eventId: "evt-fix-1",
        fingerprint: "fp-fix-1",
        failedAt: "2026-02-26T22:55:00.000Z",
        errorCategory: "transport",
        payload: { parserVersion: "1.2.0", mappingVersion: "2026.02.26-1" },
      },
      {
        eventId: "evt-fix-2",
        fingerprint: "fp-fix-2",
        failedAt: "2026-02-26T22:56:00.000Z",
        errorCategory: "enrichment",
        payload: { parserVersion: "1.2.0", mappingVersion: "2026.02.26-1" },
      },
      {
        eventId: "evt-old-window",
        fingerprint: "fp-old-window",
        failedAt: "2026-02-26T22:00:00.000Z",
        errorCategory: "transport",
        payload: { parserVersion: "1.2.0", mappingVersion: "2026.02.26-1" },
      },
      {
        eventId: "evt-duplicate",
        fingerprint: "fp-duplicate",
        failedAt: "2026-02-26T22:58:00.000Z",
        errorCategory: "transport",
        payload: { parserVersion: "1.2.0", mappingVersion: "2026.02.26-1" },
      },
      {
        failedAt: "2026-02-26T22:59:00.000Z",
        errorCategory: "transport",
        payload: { parserVersion: "1.2.0", mappingVersion: "2026.02.26-1" },
      },
    ];

    let releaseFirstReplay: (() => void) | null = null;
    const firstReplayBlocked = new Promise<void>((resolve) => {
      releaseFirstReplay = resolve;
    });

    let parserFixApplied = false;
    let mappingFixApplied = false;
    let reprocessCalls = 0;
    const reprocessor = vi.fn<ReplayEventReprocessor["reprocess"]>(async () => {
      reprocessCalls += 1;
      if (reprocessCalls === 1) {
        await firstReplayBlocked;
      }
      if (!parserFixApplied || !mappingFixApplied) {
        throw new Error("parser/mapping fix not applied");
      }
    });

    const routes = registerReplayRoutesWithDependencies({
      now: clock.now,
      jobStore,
      dedupeStore,
      reader: {
        readFailedEvents: () => dlqEvents,
      },
      reprocessor: {
        reprocess: reprocessor,
      },
      jobIdFactory: () => "job-recovery-1",
    });

    const started = await routes.startReplay({
      tenantId: "tenant-1",
      sourceType: "syslog",
      from: "2026-02-26T22:00:00.000Z",
      to: "2026-02-26T23:00:00.000Z",
    });

    if (!started.ok) {
      throw new Error(`expected replay start success, received ${started.error.code}`);
    }

    expect(started.status).toBe(202);
    const runningStatus = routes.getReplayStatus({ jobId: started.data.jobId });
    expect(runningStatus).toMatchObject({
      ok: true,
      status: 200,
      data: {
        status: "running",
      },
    });
    if (!runningStatus.ok) {
      throw new Error("expected running replay status");
    }
    expect(runningStatus.data.counters.read).toBeGreaterThanOrEqual(1);

    const paused = routes.pauseReplay({ jobId: started.data.jobId });
    expect(paused).toMatchObject({
      ok: true,
      status: 200,
      data: {
        status: "paused",
      },
    });

    parserFixApplied = true;
    mappingFixApplied = true;
    releaseFirstReplay?.();
    clock.advanceMinutes(1);

    const resumed = await routes.resumeReplay({ jobId: started.data.jobId });
    expect(resumed).toMatchObject({
      ok: true,
      status: 200,
      data: {
        status: "running",
      },
    });

    const timeoutMs = 1_000;
    const waitStartedAt = Date.now();
    for (;;) {
      const status = routes.getReplayStatus({ jobId: started.data.jobId });
      if (status.ok && status.data.status === "completed") {
        expect(status.data.counters).toMatchObject({
          read: 5,
          reprocessed: 2,
          failed: 1,
          deduplicated: 2,
        });
        break;
      }

      if (Date.now() - waitStartedAt > timeoutMs) {
        throw new Error("timed out waiting for replay completion");
      }

      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    expect(reprocessor).toHaveBeenCalledTimes(2);
    expect(reprocessor).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventId: "evt-fix-1",
      }),
      expect.objectContaining({
        writeMode: "create_only",
      }),
    );
    expect(reprocessor).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventId: "evt-fix-2",
      }),
      expect.objectContaining({
        writeMode: "create_only",
      }),
    );
  });
});
