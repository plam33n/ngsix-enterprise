import { describe, expect, it } from "vitest";

import { InMemoryCorrelationAlertWriter } from "../src/output/alert-writer";
import { createCorrelationRunner } from "../src/runtime/correlation-runner";
import { buildDedupeKey, computeTimeBucket } from "../src/state/dedupe-key";
import { InMemoryDedupeStore } from "../src/state/dedupe-store";
import { InMemorySuppressionStore } from "../src/state/suppression-store";
import { InMemoryRuleVersionStore } from "../../rule-service/src/rules/rule-version-store";

function seedVersionStore(definition: Record<string, unknown>) {
  const store = new InMemoryRuleVersionStore();
  store.createRuleDraft({
    tenantId: "tenant-a",
    ruleId: "rule-1",
    definition,
    createdBy: "det-engineer",
    createdAt: "2026-02-27T10:00:00.000Z",
  });
  store.activateRuleVersion({
    tenantId: "tenant-a",
    id: "rule-1",
    version: 1,
    actor: "det-engineer",
    occurredAt: "2026-02-27T10:00:05.000Z",
    expectedPointer: {
      seqNo: 0,
      primaryTerm: 1,
    },
  });
  return store;
}

function buildEvents() {
  return [
    {
      eventId: "evt-1",
      tenantId: "tenant-a",
      entityKey: "host-1",
      eventType: "auth_failure",
      eventTime: "2026-02-27T10:00:05.000Z",
    },
    {
      eventId: "evt-2",
      tenantId: "tenant-a",
      entityKey: "host-1",
      eventType: "process_start",
      eventTime: "2026-02-27T10:00:08.000Z",
    },
  ];
}

describe("dedupe/suppression runtime", () => {
  it("builds deterministic dedupe key from rule + tenant + entity + time bucket key tuple", () => {
    const bucket = computeTimeBucket("2026-02-27T10:00:08.000Z", 60_000);
    expect(bucket).toBe("2026-02-27T10:00:00.000Z");

    const key = buildDedupeKey({
      ruleId: "rule-1",
      tenantId: "tenant-a",
      entityKey: "host-1",
      eventTime: "2026-02-27T10:00:08.000Z",
      bucketMs: 60_000,
    });

    expect(key).toBe("rule-1|tenant-a|host-1|2026-02-27T10:00:00.000Z");
  });

  it("tracks suppression counters deterministically for repeated key matches", () => {
    const suppression = new InMemorySuppressionStore();
    const first = suppression.evaluate({
      dedupeKey: "rule-1|tenant-a|host-1|bucket",
      occurredAt: "2026-02-27T10:00:08.000Z",
      suppressionWindowMs: 15 * 60 * 1000,
      alertId: "alert-1",
      severity: 2,
      criticalContextHash: "ctx-1",
    });
    const second = suppression.evaluate({
      dedupeKey: "rule-1|tenant-a|host-1|bucket",
      occurredAt: "2026-02-27T10:05:08.000Z",
      suppressionWindowMs: 15 * 60 * 1000,
      alertId: "alert-2",
      severity: 2,
      criticalContextHash: "ctx-1",
    });

    expect(first.action).toBe("emit");
    expect(second.action).toBe("suppress");
    expect(second.referencedAlertId).toBe("alert-1");
    expect(second.state.suppressedCount).toBe(1);
  });

  it("reopen behavior triggers when severity increases inside suppression window", async () => {
    const versionStore = seedVersionStore({
      severity: 2,
      criticalContext: "ctx-1",
      correlationPattern: {
        type: "sequence",
        steps: ["auth_failure", "process_start"],
      },
    });

    const dedupeStore = new InMemoryDedupeStore();
    const suppressionStore = new InMemorySuppressionStore();
    const runner = createCorrelationRunner({
      ruleVersionStore: versionStore,
      metadataStore: { write() {} },
      dedupeStore,
      suppressionStore,
      alertWriter: new InMemoryCorrelationAlertWriter(),
      now: () => "2026-02-27T10:00:12.000Z",
    });

    await runner.execute({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      rulePackId: "pack-v1",
      events: buildEvents(),
      globalLatenessMs: 10_000,
      suppressionWindowMs: 15 * 60 * 1000,
      dedupeBucketMs: 60_000,
    });

    versionStore.createRuleDraft({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      definition: {
        severity: 4,
        criticalContext: "ctx-1",
        correlationPattern: {
          type: "sequence",
          steps: ["auth_failure", "process_start"],
        },
      },
      createdBy: "det-engineer",
      createdAt: "2026-02-27T10:00:10.000Z",
    });
    versionStore.activateRuleVersion({
      tenantId: "tenant-a",
      id: "rule-1",
      version: 2,
      actor: "det-engineer",
      occurredAt: "2026-02-27T10:00:11.000Z",
      expectedPointer: {
        seqNo: 1,
        primaryTerm: 1,
      },
    });

    const second = await runner.execute({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      rulePackId: "pack-v1",
      events: buildEvents(),
      globalLatenessMs: 10_000,
      suppressionWindowMs: 15 * 60 * 1000,
      dedupeBucketMs: 60_000,
    });

    expect(second.alertDecisions[0]).toMatchObject({
      action: "emitted",
      reason: "escalated",
    });
  });

  it("reopen behavior triggers on critical-context change inside suppression window", async () => {
    const versionStore = seedVersionStore({
      severity: 2,
      criticalContext: "ctx-1",
      correlationPattern: {
        type: "sequence",
        steps: ["auth_failure", "process_start"],
      },
    });

    const suppressionStore = new InMemorySuppressionStore();
    const runnerBefore = createCorrelationRunner({
      ruleVersionStore: versionStore,
      metadataStore: { write() {} },
      suppressionStore,
      alertWriter: new InMemoryCorrelationAlertWriter(),
      now: () => "2026-02-27T10:00:12.000Z",
    });

    await runnerBefore.execute({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      rulePackId: "pack-v1",
      events: buildEvents(),
      globalLatenessMs: 10_000,
      suppressionWindowMs: 15 * 60 * 1000,
      dedupeBucketMs: 60_000,
    });

    versionStore.createRuleDraft({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      definition: {
        severity: 2,
        criticalContext: "ctx-2",
        correlationPattern: {
          type: "sequence",
          steps: ["auth_failure", "process_start"],
        },
      },
      createdBy: "det-engineer",
      createdAt: "2026-02-27T10:00:14.000Z",
    });
    versionStore.activateRuleVersion({
      tenantId: "tenant-a",
      id: "rule-1",
      version: 2,
      actor: "det-engineer",
      occurredAt: "2026-02-27T10:00:15.000Z",
      expectedPointer: {
        seqNo: 1,
        primaryTerm: 1,
      },
    });

    const runnerAfter = createCorrelationRunner({
      ruleVersionStore: versionStore,
      metadataStore: { write() {} },
      suppressionStore,
      alertWriter: new InMemoryCorrelationAlertWriter(),
      now: () => "2026-02-27T10:00:16.000Z",
    });

    const result = await runnerAfter.execute({
      tenantId: "tenant-a",
      ruleId: "rule-1",
      rulePackId: "pack-v1",
      events: buildEvents(),
      globalLatenessMs: 10_000,
      suppressionWindowMs: 15 * 60 * 1000,
      dedupeBucketMs: 60_000,
    });

    expect(result.alertDecisions[0]).toMatchObject({
      action: "emitted",
      reason: "escalated",
    });
  });

  it("uses create-only alert writer for idempotent replay writes", () => {
    const writer = new InMemoryCorrelationAlertWriter();
    const document = {
      alertId: "alert-1",
      dedupeKey: "rule-1|tenant-a|host-1|bucket",
      tenantId: "tenant-a",
      ruleId: "rule-1",
      rulePackId: "pack-v1",
      ruleVersion: 1,
      correlationRunId: "run-1",
      matchEventIds: ["evt-1", "evt-2"],
      severity: 2,
      suppression: {
        suppressedCount: 0,
        reopenCount: 0,
        referencedAlertId: null,
        reason: "new-window" as const,
      },
      explainability: {
        patternType: "sequence",
        contextHash: "ctx-1",
        evaluatedAt: "2026-02-27T10:00:12.000Z",
      },
      createdAt: "2026-02-27T10:00:12.000Z",
    };

    expect(writer.createOnly(document)).toEqual({ created: true, duplicate: false });
    expect(writer.createOnly(document)).toEqual({ created: false, duplicate: true });
  });
});
