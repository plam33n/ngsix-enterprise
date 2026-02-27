import { describe, expect, it } from "vitest";

import {
  InMemoryRuleVersionStore,
  PointerConflictError,
} from "../src/rules/rule-version-store";

describe("rule-pack versioning store", () => {
  it("preserves immutable pack history across activations", () => {
    const store = new InMemoryRuleVersionStore();
    const createdAt = "2026-02-27T00:00:00.000Z";

    const v1 = store.createRulePackDraft({
      tenantId: "tenant-a",
      packId: "pack-1",
      definition: { rules: ["r1"] },
      createdBy: "engineer-a",
      createdAt,
    });
    const v2 = store.createRulePackDraft({
      tenantId: "tenant-a",
      packId: "pack-1",
      definition: { rules: ["r1", "r2"] },
      createdBy: "engineer-b",
      createdAt: "2026-02-27T01:00:00.000Z",
    });

    expect(v1.metadata).toMatchObject({
      version: 1,
      createdBy: "engineer-a",
      createdAt,
    });
    expect(v2.metadata.version).toBe(2);

    const pointer = store.activateRulePackVersion({
      tenantId: "tenant-a",
      id: "pack-1",
      version: 2,
      actor: "engineer-b",
      occurredAt: "2026-02-27T01:01:00.000Z",
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    expect(pointer).toMatchObject({
      version: 2,
      seqNo: 1,
      primaryTerm: 1,
      updatedBy: "engineer-b",
    });

    const history = store.listRulePackVersions("tenant-a", "pack-1");
    expect(history).toHaveLength(2);
    expect(history[0].metadata.version).toBe(1);
    expect(history[1].metadata.version).toBe(2);
    expect(history[1].metadata.activatedAt).toBe("2026-02-27T01:01:00.000Z");
  });

  it("supports activation cutover and explicit deactivation without overwriting previous versions", () => {
    const store = new InMemoryRuleVersionStore();
    store.createRulePackDraft({
      tenantId: "tenant-a",
      packId: "pack-2",
      definition: { rules: ["r1"] },
      createdBy: "engineer-a",
    });
    store.createRulePackDraft({
      tenantId: "tenant-a",
      packId: "pack-2",
      definition: { rules: ["r1", "r2"] },
      createdBy: "engineer-b",
    });

    const firstActive = store.activateRulePackVersion({
      tenantId: "tenant-a",
      id: "pack-2",
      version: 1,
      actor: "engineer-a",
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });
    const secondActive = store.activateRulePackVersion({
      tenantId: "tenant-a",
      id: "pack-2",
      version: 2,
      actor: "engineer-b",
      expectedPointer: {
        seqNo: firstActive.seqNo,
        primaryTerm: firstActive.primaryTerm,
      },
    });

    expect(firstActive.version).toBe(1);
    expect(secondActive.version).toBe(2);

    const disabled = store.deactivateRulePack({
      tenantId: "tenant-a",
      id: "pack-2",
      actor: "engineer-c",
      expectedPointer: {
        seqNo: secondActive.seqNo,
        primaryTerm: secondActive.primaryTerm,
      },
    });
    expect(disabled.version).toBeNull();

    const history = store.listRulePackVersions("tenant-a", "pack-2");
    expect(history).toHaveLength(2);
    expect(history[0].metadata.version).toBe(1);
    expect(history[1].metadata.version).toBe(2);
  });

  it("rejects stale pointer updates using compare-and-set metadata", () => {
    const store = new InMemoryRuleVersionStore();
    store.createRulePackDraft({
      tenantId: "tenant-a",
      packId: "pack-3",
      definition: { rules: ["r1"] },
      createdBy: "engineer-a",
    });

    store.activateRulePackVersion({
      tenantId: "tenant-a",
      id: "pack-3",
      version: 1,
      actor: "engineer-a",
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    expect(() =>
      store.deactivateRulePack({
        tenantId: "tenant-a",
        id: "pack-3",
        actor: "engineer-b",
        expectedPointer: {
          seqNo: 0,
          primaryTerm: 1,
        },
      }),
    ).toThrowError(PointerConflictError);
  });
});
