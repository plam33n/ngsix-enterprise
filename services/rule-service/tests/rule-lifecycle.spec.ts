import { describe, expect, it } from "vitest";

import { registerRulePackRoutes } from "../src/routes/rule-packs";
import { registerRuleRoutes } from "../src/routes/rules";
import { InMemoryRuleVersionStore } from "../src/rules/rule-version-store";

describe("rule lifecycle routes", () => {
  it("creates and edits draft versions without auto-activating", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    const routes = registerRuleRoutes({
      resolveTenantState: () => "active",
      versionStore,
      actorUserId: "engineer-a",
      now: () => "2026-02-27T10:00:00.000Z",
    });

    const created = await routes.createRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-1",
      changes: { name: "Suspicious PowerShell", enabled: false },
    });
    const edited = await routes.editRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-1",
      changes: { name: "Suspicious PowerShell v2", enabled: false },
    });

    expect(created).toMatchObject({
      ok: true,
      status: 200,
      data: {
        ruleId: "rule-1",
        version: 1,
        state: "draft",
      },
    });
    expect(edited).toMatchObject({
      ok: true,
      status: 200,
      data: {
        ruleId: "rule-1",
        version: 2,
        state: "draft",
      },
    });
    expect(versionStore.getRuleActivePointer("tenant-1", "rule-1").version).toBeNull();
  });

  it("requires explicit activate and deactivate mutations while preserving versions", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    const routes = registerRuleRoutes({
      resolveTenantState: () => "active",
      versionStore,
      loadRecentEvents: () => [
        { event_type: "auth_failure", host: "ws-1" },
        { event_type: "process_start", host: "ws-2" },
      ],
      actorUserId: "engineer-a",
      now: () => "2026-02-27T10:00:00.000Z",
    });

    await routes.createRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-2",
      changes: {
        name: "Impossible Travel",
        detection: {
          all: [{ field: "event_type", equals: "auth_failure" }],
        },
        minDryRunMatches: 1,
      },
    });
    await routes.editRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-2",
      changes: {
        name: "Impossible Travel tuned",
        detection: {
          all: [{ field: "event_type", equals: "auth_failure" }],
        },
        minDryRunMatches: 1,
      },
    });

    const activated = await routes.activateRule({
      tenantId: "tenant-1",
      ruleId: "rule-2",
      version: 2,
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    expect(activated).toMatchObject({
      ok: true,
      status: 200,
      data: {
        ruleId: "rule-2",
        version: 2,
        state: "active",
      },
    });
    expect(versionStore.getRuleActivePointer("tenant-1", "rule-2").version).toBe(2);

    const deactivated = await routes.deactivateRule({
      tenantId: "tenant-1",
      ruleId: "rule-2",
      expectedPointer: {
        seqNo: 1,
        primaryTerm: 1,
      },
    });

    expect(deactivated).toMatchObject({
      ok: true,
      status: 200,
      data: {
        ruleId: "rule-2",
        version: null,
        state: "inactive",
      },
    });
    expect(versionStore.listRuleVersions("tenant-1", "rule-2")).toHaveLength(2);
  });

  it("returns validation error when activate preflight fails syntax checks", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    const routes = registerRuleRoutes({
      resolveTenantState: () => "active",
      versionStore,
      loadRecentEvents: () => [{ event_type: "auth_failure" }],
    });

    await routes.createRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-validation",
      changes: {
        name: "invalid rule",
        detection: {},
      },
    });

    const response = await routes.activateRule({
      tenantId: "tenant-1",
      ruleId: "rule-validation",
      version: 1,
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    expect(response).toMatchObject({
      ok: false,
      status: 400,
      error: {
        code: "RULE_VALIDATION_FAILED",
        tenantId: "tenant-1",
      },
    });
    expect(versionStore.getRuleActivePointer("tenant-1", "rule-validation").version).toBeNull();
  });

  it("returns dry-run error when activate preflight does not meet minimum matches", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    const routes = registerRuleRoutes({
      resolveTenantState: () => "active",
      versionStore,
      loadRecentEvents: () => [{ event_type: "process_start" }],
    });

    await routes.createRuleDraft({
      tenantId: "tenant-1",
      ruleId: "rule-dry-run",
      changes: {
        name: "dry-run gated rule",
        detection: {
          all: [{ field: "event_type", equals: "auth_failure" }],
        },
        minDryRunMatches: 1,
      },
    });

    const response = await routes.activateRule({
      tenantId: "tenant-1",
      ruleId: "rule-dry-run",
      version: 1,
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    expect(response).toMatchObject({
      ok: false,
      status: 400,
      error: {
        code: "RULE_DRY_RUN_FAILED",
        tenantId: "tenant-1",
      },
    });
    expect(versionStore.getRuleActivePointer("tenant-1", "rule-dry-run").version).toBeNull();
  });

  it.each(["suspended", "archived"] as const)(
    "returns deterministic blocked-write payload for %s tenant",
    async (state) => {
      const versionStore = new InMemoryRuleVersionStore();
      const routes = registerRuleRoutes({
        resolveTenantState: () => state,
        versionStore,
      });

      const response = await routes.createRuleDraft({
        tenantId: `tenant-${state}`,
        ruleId: "rule-3",
        changes: { name: "Blocked rule" },
      });

      expect(response).toMatchObject({
        ok: false,
        status: 403,
        error: {
          code: "TENANT_WRITE_BLOCKED",
          tenantId: `tenant-${state}`,
          state,
        },
      });
      expect(versionStore.listRuleVersions(`tenant-${state}`, "rule-3")).toHaveLength(0);
    },
  );
});

describe("rule pack routes", () => {
  it("supports deterministic pack draft-first activation lifecycle", async () => {
    const versionStore = new InMemoryRuleVersionStore();
    const routes = registerRulePackRoutes({
      resolveTenantState: () => "active",
      versionStore,
      actorUserId: "engineer-a",
    });

    const draft = await routes.createDraft({
      tenantId: "tenant-1",
      packId: "pack-a",
      definition: { ruleIds: ["rule-1"] },
    });

    const active = await routes.activate({
      tenantId: "tenant-1",
      packId: "pack-a",
      version: 1,
      expectedPointer: {
        seqNo: 0,
        primaryTerm: 1,
      },
    });

    const inactive = await routes.deactivate({
      tenantId: "tenant-1",
      packId: "pack-a",
      expectedPointer: {
        seqNo: 1,
        primaryTerm: 1,
      },
    });

    expect(draft).toMatchObject({
      ok: true,
      status: 200,
      data: {
        packId: "pack-a",
        version: 1,
        state: "draft",
      },
    });
    expect(active).toMatchObject({
      ok: true,
      status: 200,
      data: {
        packId: "pack-a",
        version: 1,
        state: "active",
      },
    });
    expect(inactive).toMatchObject({
      ok: true,
      status: 200,
      data: {
        packId: "pack-a",
        version: null,
        state: "inactive",
      },
    });
  });
});
