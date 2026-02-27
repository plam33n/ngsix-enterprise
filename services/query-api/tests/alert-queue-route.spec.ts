import { describe, expect, it } from "vitest";

import {
  computeTriagePriority,
  DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
} from "../src/alerts/triage-priority";
import {
  AlertQueueRecord,
  handleAlertQueueClaimRequest,
  handleAlertQueueListRequest,
  handleAlertQueueStatusUpdateRequest,
} from "../src/routes/alert-queue";
import { QueryTenantMembership } from "../src/tenant-context";

describe("alert queue priority score", () => {
  it("computes deterministic score components from severity, recency, and dedupe", () => {
    const score = computeTriagePriority(
      {
        alertId: "alert-1",
        severity: 4,
        createdAt: "2026-02-27T00:05:00.000Z",
        dedupeCount: 6,
      },
      {
        now: new Date("2026-02-27T00:10:00.000Z"),
      },
    );

    expect(score.components).toEqual({
      severity: 0.48,
      recency: 0.2875,
      dedupe: 0.03,
    });
    expect(score.score).toBe(0.7975);
    expect(score.sortTuple).toEqual([0.7975, 4, 1772150700000, "alert-1"]);
  });

  it("uses stable tie-break order when score is equal", () => {
    const now = new Date("2026-02-27T00:10:00.000Z");
    const candidates = [
      computeTriagePriority(
        {
          alertId: "alert-b",
          severity: 3,
          createdAt: "2026-02-27T00:08:00.000Z",
          dedupeCount: 4,
        },
        { now },
      ),
      computeTriagePriority(
        {
          alertId: "alert-a",
          severity: 3,
          createdAt: "2026-02-27T00:08:00.000Z",
          dedupeCount: 4,
        },
        { now },
      ),
    ];

    const ordered = candidates.sort((left, right) => {
      if (left.sortTuple[0] !== right.sortTuple[0]) {
        return right.sortTuple[0] - left.sortTuple[0];
      }
      if (left.sortTuple[1] !== right.sortTuple[1]) {
        return right.sortTuple[1] - left.sortTuple[1];
      }
      if (left.sortTuple[2] !== right.sortTuple[2]) {
        return right.sortTuple[2] - left.sortTuple[2];
      }
      return left.sortTuple[3].localeCompare(right.sortTuple[3]);
    });

    expect(ordered.map((item) => item.sortTuple[3])).toEqual(["alert-a", "alert-b"]);
  });

  it("supports configuration-driven weights without nondeterministic drift", () => {
    const configured = computeTriagePriority(
      {
        alertId: "alert-custom",
        severity: 5,
        createdAt: "2026-02-27T00:09:00.000Z",
        dedupeCount: 20,
      },
      {
        now: new Date("2026-02-27T00:10:00.000Z"),
        weights: {
          ...DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
          recency: 0.2,
          dedupe: 0.2,
        },
      },
    );

    expect(configured.score).toBe(0.998333);
    expect(configured.components).toEqual({
      severity: 0.6,
      recency: 0.198333,
      dedupe: 0.2,
    });
  });
});

function queueMemberships(): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role: "analyst", state: "active" },
    { tenant_id: "tenant-bravo", role: "analyst", state: "active" },
  ];
}

function queueFixtures(): AlertQueueRecord[] {
  return [
    {
      alert_id: "alert-001",
      tenant_id: "tenant-alpha",
      rule_id: "rule-1",
      rule_version: 1,
      correlation_run_id: "run-1",
      evaluated_at: "2026-02-27T00:09:55.000Z",
      created_at: "2026-02-27T00:09:50.000Z",
      severity: 5,
      status: "new",
      owner_id: null,
      dedupe_count: 2,
    },
    {
      alert_id: "alert-002",
      tenant_id: "tenant-alpha",
      rule_id: "rule-1",
      rule_version: 1,
      correlation_run_id: "run-1",
      evaluated_at: "2026-02-27T00:08:00.000Z",
      created_at: "2026-02-27T00:08:00.000Z",
      severity: 4,
      status: "in_progress",
      owner_id: "analyst-2",
      dedupe_count: 9,
    },
    {
      alert_id: "alert-003",
      tenant_id: "tenant-alpha",
      rule_id: "rule-2",
      rule_version: 2,
      correlation_run_id: "run-2",
      evaluated_at: "2026-02-27T00:07:00.000Z",
      created_at: "2026-02-27T00:07:00.000Z",
      severity: 5,
      status: "new",
      owner_id: null,
      dedupe_count: 20,
    },
  ];
}

describe("alert queue tenant filter cursor behavior", () => {
  it("enforces tenant-safe queue reads and deterministic order", async () => {
    const result = await handleAlertQueueListRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        now: "2026-02-27T00:10:00.000Z",
      },
      async () => queueFixtures(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected queue error: ${result.error.code}`);
    }

    expect(result.activeTenantId).toBe("tenant-alpha");
    expect(result.items.map((item) => item.alert_id)).toEqual(["alert-003", "alert-001", "alert-002"]);
    expect(result.items[0].priority.score).toBeGreaterThan(result.items[1].priority.score);
  });

  it("applies owner status severity filter combinations", async () => {
    const result = await handleAlertQueueListRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        ownerId: "unassigned",
        statuses: ["new"],
        severities: [5],
        now: "2026-02-27T00:10:00.000Z",
      },
      async () => queueFixtures(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`unexpected queue error: ${result.error.code}`);
    }

    expect(result.items.map((item) => item.alert_id)).toEqual(["alert-003", "alert-001"]);
    expect(result.items.every((item) => item.owner_id === null)).toBe(true);
    expect(result.items.every((item) => item.status === "new")).toBe(true);
  });

  it("returns stable cursor pagination under deterministic sort tuples", async () => {
    const pageOne = await handleAlertQueueListRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        limit: 2,
        now: "2026-02-27T00:10:00.000Z",
      },
      async () => queueFixtures(),
    );

    expect(pageOne.ok).toBe(true);
    if (!pageOne.ok) {
      throw new Error(`unexpected queue error: ${pageOne.error.code}`);
    }

    expect(pageOne.items.map((item) => item.alert_id)).toEqual(["alert-003", "alert-001"]);
    expect(pageOne.nextCursor).toBeTruthy();

    const pageTwo = await handleAlertQueueListRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        limit: 2,
        cursor: pageOne.nextCursor,
        now: "2026-02-27T00:10:00.000Z",
      },
      async () => queueFixtures(),
    );

    expect(pageTwo.ok).toBe(true);
    if (!pageTwo.ok) {
      throw new Error(`unexpected queue error: ${pageTwo.error.code}`);
    }

    expect(pageTwo.items.map((item) => item.alert_id)).toEqual(["alert-002"]);
    expect(pageTwo.nextCursor).toBeNull();
  });
});

describe("alert queue claim status conflict behavior", () => {
  it("requires alerts to be unassigned before claim and returns deterministic conflict", async () => {
    const alreadyClaimed = await handleAlertQueueClaimRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        actorUserId: "analyst-1",
        alertId: "alert-002",
      },
      async () => queueFixtures().find((item) => item.alert_id === "alert-002") ?? null,
      async () => null,
    );

    expect(alreadyClaimed).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "AlertAlreadyClaimed",
        message: "alert alert-002 is already claimed",
      },
    });

    const raceConflict = await handleAlertQueueClaimRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        actorUserId: "analyst-1",
        alertId: "alert-001",
      },
      async () => queueFixtures().find((item) => item.alert_id === "alert-001") ?? null,
      async () => null,
    );

    expect(raceConflict).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "AlertClaimConflict",
        message: "alert alert-001 was claimed by another analyst",
      },
    });

    const claimed = await handleAlertQueueClaimRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        actorUserId: "analyst-1",
        alertId: "alert-001",
      },
      async () => queueFixtures().find((item) => item.alert_id === "alert-001") ?? null,
      async (input) => ({
        ...(queueFixtures().find((item) => item.alert_id === input.alertId) as AlertQueueRecord),
        owner_id: input.ownerId,
      }),
    );

    expect(claimed.ok).toBe(true);
    if (!claimed.ok) {
      throw new Error(`unexpected claim error: ${claimed.error.code}`);
    }
    expect(claimed.item).toEqual({
      alert_id: "alert-001",
      owner_id: "analyst-1",
      status: "new",
    });
  });

  it("enforces fixed status enum and conflict-safe queue status update", async () => {
    const invalid = await handleAlertQueueStatusUpdateRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-001",
        status: "closed",
      },
      async () => queueFixtures()[0],
      async () => queueFixtures()[0],
    );

    expect(invalid).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "InvalidAlertStatus",
        message: "status must be one of new, in_progress, escalated, resolved, false_positive",
      },
    });

    const conflict = await handleAlertQueueStatusUpdateRequest(
      {
        memberships: queueMemberships(),
        requestedTenantId: "tenant-alpha",
        alertId: "alert-001",
        status: "resolved",
      },
      async () => queueFixtures()[0],
      async () => null,
    );

    expect(conflict).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "AlertStatusConflict",
        message: "alert alert-001 status update conflicted with another write",
      },
    });
  });
});
