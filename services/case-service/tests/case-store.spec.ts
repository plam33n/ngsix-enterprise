import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { CaseDomainError } from "../src/domain/case";
import {
  CaseStoreVersionConflictError,
  InMemoryCaseStore,
} from "../src/store/case-store";
import {
  CaseTimelineEvent,
  CaseTimelineStore,
  InMemoryCaseTimelineStore,
} from "../src/store/case-timeline-store";

const migrationPath = "infra/postgres/migrations/0004_case_workflow.sql";

function readMigration(): string {
  return readFileSync(migrationPath, "utf8");
}

describe("case workflow schema", () => {
  it("defines a fixed case_status enum", () => {
    const migration = readMigration();
    expect(migration).toContain("create type case_status as enum");
    expect(migration).toContain("'open'");
    expect(migration).toContain("'investigating'");
    expect(migration).toContain("'waiting_external'");
    expect(migration).toContain("'escalated'");
    expect(migration).toContain("'closed'");
  });
});

describe("case workflow timeline", () => {
  it("stores append-only case_timeline_events with immutable guards", () => {
    const migration = readMigration();
    expect(migration).toContain("create table if not exists case_timeline_events");
    expect(migration).toContain("primary key (tenant_id, case_id, event_id)");
    expect(migration).toContain("create trigger trg_case_timeline_append_only_update");
    expect(migration).toContain("create trigger trg_case_timeline_append_only_delete");
    expect(migration).toContain("raise exception 'case_timeline_events are append-only'");
  });
});

describe("case workflow escalation constraints", () => {
  it("requires escalation reason, target severity, and destination metadata", () => {
    const migration = readMigration();
    expect(migration).toContain("event_type <> 'case_escalated'");
    expect(migration).toContain("escalation_reason is not null");
    expect(migration).toContain("escalation_target_severity is not null");
    expect(migration).toContain("escalation_destination_owner is not null");
    expect(migration).toContain("escalation_destination_tier is not null");
  });
});

function createStore(timelineStore?: CaseTimelineStore): InMemoryCaseStore {
  let nowCounter = 0;
  let idCounter = 0;
  return new InMemoryCaseStore({
    timelineStore: timelineStore ?? new InMemoryCaseTimelineStore(),
    now: () => {
      nowCounter += 1;
      return `2026-02-27T00:00:${String(nowCounter).padStart(2, "0")}.000Z`;
    },
    idGenerator: () => {
      idCounter += 1;
      return `event-${idCounter}`;
    },
  });
}

describe("case store timeline contracts", () => {
  it("appends assignment, status, note, and escalation events for each mutation", () => {
    const store = createStore();
    const created = store.createCase({
      tenantId: "tenant-1",
      caseId: "case-1",
      title: "Suspicious process chain",
      actorUserId: "analyst-a",
    });

    const assigned = store.assignCase({
      tenantId: "tenant-1",
      caseId: "case-1",
      expectedVersion: created.version,
      actorUserId: "analyst-a",
      assignedToUserId: "analyst-b",
    });
    const investigating = store.changeStatus({
      tenantId: "tenant-1",
      caseId: "case-1",
      expectedVersion: assigned.version,
      actorUserId: "analyst-b",
      nextStatus: "investigating",
    });
    const noted = store.addNote({
      tenantId: "tenant-1",
      caseId: "case-1",
      expectedVersion: investigating.version,
      actorUserId: "analyst-b",
      noteBody: "Validated suspicious lateral movement",
    });
    const escalated = store.escalateCase({
      tenantId: "tenant-1",
      caseId: "case-1",
      expectedVersion: noted.version,
      actorUserId: "lead-a",
      payload: {
        reason: "Need Tier 2 escalation",
        targetSeverity: "critical",
        destination: {
          owner: "tier2-lead",
          tier: "tier2",
        },
      },
    });

    expect(escalated.status).toBe("escalated");
    expect(escalated.version).toBe(5);
    expect(escalated.lastEscalation).toEqual({
      reason: "Need Tier 2 escalation",
      targetSeverity: "critical",
      destination: {
        owner: "tier2-lead",
        tier: "tier2",
      },
    });

    const timeline = store.listTimeline("tenant-1", "case-1");
    expect(timeline).toHaveLength(5);
    expect(timeline.map((event) => event.eventType)).toEqual([
      "case_created",
      "case_assigned",
      "case_status_changed",
      "case_note_added",
      "case_escalated",
    ]);
    expect(timeline.map((event) => event.sequenceNo)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("case store optimistic concurrency", () => {
  it("rejects stale expectedVersion updates deterministically", () => {
    const store = createStore();
    const created = store.createCase({
      tenantId: "tenant-1",
      caseId: "case-2",
      title: "Brute-force series",
      actorUserId: "analyst-a",
    });

    expect(() =>
      store.assignCase({
        tenantId: "tenant-1",
        caseId: "case-2",
        expectedVersion: created.version + 1,
        actorUserId: "analyst-a",
        assignedToUserId: "analyst-b",
      }),
    ).toThrow(CaseStoreVersionConflictError);
  });
});

class FailingTimelineStore implements CaseTimelineStore {
  append(_event: CaseTimelineEvent): void {
    throw new Error("append failed");
  }

  list(_tenantId: string, _caseId: string): CaseTimelineEvent[] {
    return [];
  }
}

describe("case store atomic head and timeline writes", () => {
  it("does not persist case head updates when timeline append fails", () => {
    const store = createStore(new FailingTimelineStore());

    expect(() =>
      store.createCase({
        tenantId: "tenant-1",
        caseId: "case-atomic",
        title: "Atomic write test",
        actorUserId: "analyst-a",
      }),
    ).toThrowError("append failed");

    expect(store.getCase("tenant-1", "case-atomic")).toBeNull();
  });
});

describe("case escalation guardrails", () => {
  it("rejects malformed escalation payloads from store mutation commands", () => {
    const store = createStore();
    const created = store.createCase({
      tenantId: "tenant-1",
      caseId: "case-3",
      title: "Escalation guardrail case",
      actorUserId: "analyst-a",
    });

    expect(() =>
      store.escalateCase({
        tenantId: "tenant-1",
        caseId: "case-3",
        expectedVersion: created.version,
        actorUserId: "lead-a",
        payload: {
          reason: "",
          targetSeverity: "critical",
          destination: {
            owner: "tier2-lead",
            tier: "tier2",
          },
        },
      }),
    ).toThrow(CaseDomainError);
  });
});
