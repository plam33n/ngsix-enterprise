import { describe, expect, it } from "vitest";

import { registerReplayRoutesWithDependencies } from "../src/routes/replay";
import { InMemoryReplayDedupeStore } from "../../ingest-replay/src/replay-dedupe";
import { ReplayEventReprocessor, ReplayFailedEvent } from "../../ingest-replay/src/replay-orchestrator";
import { InMemoryReplayJobStore } from "../../ingest-replay/src/replay-job-store";

function createRouteHarness(
  options: {
    now?: string;
    events?: ReplayFailedEvent[];
    reprocessor?: ReplayEventReprocessor;
    globalLimit?: number;
    tenantLimit?: number;
  } = {},
) {
  return registerReplayRoutesWithDependencies({
    now: () => options.now ?? "2026-02-26T23:10:00.000Z",
    jobStore: new InMemoryReplayJobStore(),
    dedupeStore: new InMemoryReplayDedupeStore(),
    limits: {
      globalConcurrentJobs: options.globalLimit,
      tenantConcurrentJobs: options.tenantLimit,
    },
    reader: {
      readFailedEvents: () =>
        options.events ?? [
          {
            eventId: "evt-1",
            fingerprint: "fp-1",
            failedAt: "2026-02-26T23:00:00.000Z",
            errorCategory: "transport",
            payload: {},
          },
        ],
    },
    reprocessor:
      options.reprocessor ??
      ({
        reprocess: async () => undefined,
      } as ReplayEventReprocessor),
    jobIdFactory: (() => {
      let index = 0;
      return () => `job-${++index}`;
    })(),
  });
}

describe("replay routes", () => {
  it("returns deterministic code for scope window violations", async () => {
    const routes = createRouteHarness();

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

  it("returns deterministic code for concurrency limit violations", async () => {
    const blocked = new Promise<void>(() => {
      // keep job running
    });
    const routes = createRouteHarness({
      globalLimit: 1,
      tenantLimit: 1,
      reprocessor: {
        reprocess: async () => blocked,
      },
    });

    const first = await routes.startReplay({
      tenantId: "tenant-1",
      sourceType: "syslog",
      from: "2026-02-26T21:00:00.000Z",
      to: "2026-02-26T21:30:00.000Z",
    });
    expect(first).toMatchObject({
      ok: true,
      status: 202,
    });

    const second = await routes.startReplay({
      tenantId: "tenant-2",
      sourceType: "syslog",
      from: "2026-02-26T21:00:00.000Z",
      to: "2026-02-26T21:30:00.000Z",
    });

    expect(second).toMatchObject({
      ok: false,
      status: 409,
      error: {
        code: "INGEST_REPLAY_CONCURRENCY_LIMIT_EXCEEDED",
      },
    });
  });

  it("exposes start, pause, resume, and status controls with progress counters", async () => {
    let releaseFirstReplay: (() => void) | null = null;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirstReplay = resolve;
    });
    let reprocessCalls = 0;

    const routes = createRouteHarness({
      events: [
        {
          eventId: "evt-1",
          fingerprint: "fp-1",
          failedAt: "2026-02-26T23:00:00.000Z",
          errorCategory: "transport",
          payload: {},
        },
        {
          eventId: "evt-2",
          fingerprint: "fp-2",
          failedAt: "2026-02-26T23:01:00.000Z",
          errorCategory: "transport",
          payload: {},
        },
      ],
      reprocessor: {
        async reprocess() {
          reprocessCalls += 1;
          if (reprocessCalls === 1) {
            await firstBlocked;
          }
        },
      },
    });

    const started = await routes.startReplay({
      tenantId: "tenant-1",
      sourceType: "syslog",
      from: "2026-02-26T21:00:00.000Z",
      to: "2026-02-26T21:30:00.000Z",
    });
    expect(started.ok).toBe(true);

    if (!started.ok) {
      throw new Error("expected replay start success");
    }

    const paused = routes.pauseReplay({ jobId: started.data.jobId });
    expect(paused).toMatchObject({
      ok: true,
      status: 200,
      data: {
        status: "paused",
      },
    });

    releaseFirstReplay?.();
    await new Promise((resolve) => setTimeout(resolve, 10));

    const resumed = await routes.resumeReplay({ jobId: started.data.jobId });
    expect(resumed).toMatchObject({
      ok: true,
      status: 200,
      data: {
        status: "running",
      },
    });

    const timeoutMs = 1_000;
    const startedAt = Date.now();
    for (;;) {
      const status = routes.getReplayStatus({ jobId: started.data.jobId });
      if (status.ok && status.data.status === "completed") {
        expect(status.data.counters).toMatchObject({
          read: 2,
          reprocessed: 2,
          failed: 0,
          deduplicated: 0,
        });
        break;
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error("timed out waiting for replay status completion");
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  });
});
