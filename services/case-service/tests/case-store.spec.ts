import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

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
