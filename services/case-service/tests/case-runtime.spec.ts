import { describe, expect, it } from "vitest";

import { AlertForCaseConversion } from "../src/routes/alert-case-conversion";
import { createCaseServiceServer } from "../src/server";
import { InMemoryCaseStore } from "../src/store/case-store";

function createStore(): InMemoryCaseStore {
  let nowCounter = 0;
  let idCounter = 0;
  return new InMemoryCaseStore({
    now: () => {
      nowCounter += 1;
      return `2026-02-27T00:00:${String(nowCounter).padStart(2, "0")}.000Z`;
    },
    idGenerator: () => {
      idCounter += 1;
      return `evt-${idCounter}`;
    },
  });
}

function seededAlert(): AlertForCaseConversion {
  return {
    alertId: "alert-1",
    tenantId: "tenant-alpha",
    title: "Suspicious process chain",
    ownerUserId: "analyst-1",
    evidence: [
      {
        tenantId: "tenant-alpha",
        kind: "event",
        sourceId: "event-1",
        sourceVersion: 4,
        capturedAt: "2026-02-27T00:00:00.000Z",
        deepLink: "/search?tenantId=tenant-alpha&eventIds=event-1",
      },
    ],
  };
}

describe("case-service runtime route registration", () => {
  it("executes alert conversion and case command flows through runtime paths", () => {
    const store = createStore();
    const links = new Map<string, string>();
    const server = createCaseServiceServer({
      store,
      fetchAlert: ({ alertId }) => (alertId === "alert-1" ? seededAlert() : null),
      linkAlertToCase: ({ alertId, caseId }) => {
        if (links.has(alertId)) {
          return false;
        }
        links.set(alertId, caseId);
        return true;
      },
    });

    const converted = server.handle({
      method: "POST",
      path: "/alerts/alert-1/convert-case",
      body: {
        tenantId: "tenant-alpha",
        actorUserId: "analyst-1",
      },
    });
    expect(converted.status).toBe(200);
    expect(converted.body).toMatchObject({
      ok: true,
      item: {
        caseId: "case-alert-1",
      },
    });

    const assigned = server.handle({
      method: "POST",
      path: "/cases/case-alert-1/assign",
      body: {
        tenantId: "tenant-alpha",
        expectedVersion: 1,
        actorUserId: "lead-1",
        assignedToUserId: "analyst-2",
      },
    });
    expect(assigned.status).toBe(200);
    expect(assigned.body).toMatchObject({
      ok: true,
      item: {
        case: {
          ownerUserId: "analyst-2",
        },
      },
    });

    const noted = server.handle({
      method: "POST",
      path: "/cases/case-alert-1/notes",
      body: {
        tenantId: "tenant-alpha",
        expectedVersion: 2,
        actorUserId: "analyst-2",
        noteBody: "Investigated beaconing chain.",
      },
    });
    expect(noted.status).toBe(200);

    const transitioned = server.handle({
      method: "POST",
      path: "/cases/case-alert-1/status",
      body: {
        tenantId: "tenant-alpha",
        expectedVersion: 3,
        actorUserId: "analyst-2",
        nextStatus: "investigating",
      },
    });
    expect(transitioned.status).toBe(200);

    const escalated = server.handle({
      method: "POST",
      path: "/cases/case-alert-1/escalate",
      body: {
        tenantId: "tenant-alpha",
        expectedVersion: 4,
        actorUserId: "lead-1",
        payload: {
          reason: "Need tier 2 triage",
          targetSeverity: "critical",
          destination: {
            owner: "tier2-lead",
            tier: "tier2",
          },
        },
      },
    });
    expect(escalated.status).toBe(200);
    expect(escalated.body).toMatchObject({
      ok: true,
      item: {
        case: {
          status: "escalated",
          version: 5,
        },
      },
    });
  });

  it("returns deterministic escalation validation errors through runtime paths", () => {
    const store = createStore();
    store.createCase({
      tenantId: "tenant-alpha",
      caseId: "case-2",
      title: "Escalation error case",
      actorUserId: "analyst-1",
    });

    const server = createCaseServiceServer({
      store,
      fetchAlert: () => null,
      linkAlertToCase: () => false,
    });

    const response = server.handle({
      method: "POST",
      path: "/cases/case-2/escalate",
      body: {
        tenantId: "tenant-alpha",
        expectedVersion: 1,
        actorUserId: "lead-1",
        payload: {
          reason: "",
          targetSeverity: "critical",
          destination: {
            owner: "tier2-lead",
            tier: "",
          },
        },
      },
    });

    expect(response).toEqual({
      status: 400,
      body: {
        ok: false,
        status: 400,
        error: {
          code: "CaseEscalationInvalid",
          message: "reason is required",
        },
      },
    });
  });
});
