import { describe, expect, it } from "vitest";

import {
  EvidenceRefError,
  buildEvidenceRefId,
  createEvidenceRef,
  toEvidenceCitation,
} from "../src/domain/evidence-ref";
import {
  AlertForCaseConversion,
  handleAlertToCaseConversionRequest,
} from "../src/routes/alert-case-conversion";
import {
  handleAddCaseNoteRequest,
  handleAssignCaseRequest,
  handleCaseStatusTransitionRequest,
  handleEscalateCaseRequest,
} from "../src/routes/cases";
import { InMemoryCaseStore } from "../src/store/case-store";

describe("EvidenceRef contract", () => {
  it("builds deterministic EvidenceRef identifiers", () => {
    const refId = buildEvidenceRefId("event", "tenant-alpha", "evt-123", 7);
    expect(refId).toBe("event:tenant-alpha:evt-123:v7");
  });

  it("creates citation payloads from canonical EvidenceRef data", () => {
    const evidenceRef = createEvidenceRef({
      tenantId: "tenant-alpha",
      kind: "event",
      sourceId: "evt-123",
      sourceVersion: 3,
      capturedAt: "2026-02-27T00:00:00.000Z",
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-123",
    });

    expect(evidenceRef.refId).toBe("event:tenant-alpha:evt-123:v3");
    expect(toEvidenceCitation(evidenceRef)).toEqual({
      refId: "event:tenant-alpha:evt-123:v3",
      sourceVersion: 3,
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-123",
    });
  });

  it("rejects citation link fields that do not preserve tenant-safe scope", () => {
    expect(() =>
      createEvidenceRef({
        tenantId: "tenant-alpha",
        kind: "artifact",
        sourceId: "blob-01",
        sourceVersion: 1,
        capturedAt: "2026-02-27T00:00:00.000Z",
        deepLink: "/search?tenantId=tenant-bravo&eventIds=blob-01",
      }),
    ).toThrowError(
      expect.objectContaining<EvidenceRefError>({
        code: "EVIDENCE_REF_LINK_TENANT_MISMATCH",
      }),
    );
  });
});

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

function buildClaimedAlert(): AlertForCaseConversion {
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
      {
        tenantId: "tenant-alpha",
        kind: "artifact",
        sourceId: "artifact-2",
        sourceVersion: 2,
        capturedAt: "2026-02-27T00:00:01.000Z",
        deepLink: "/tenants/tenant-alpha/artifacts/artifact-2",
      },
    ],
  };
}

describe("alert-to-case conversion route", () => {
  it("creates a case in one action and snapshots inherited evidence timeline references", () => {
    const store = createStore();
    const links = new Map<string, string>();
    const response = handleAlertToCaseConversionRequest(
      {
        tenantId: "tenant-alpha",
        alertId: "alert-1",
        actorUserId: "analyst-1",
      },
      {
        store,
        fetchAlert: () => buildClaimedAlert(),
        linkAlertToCase: ({ alertId, caseId }) => {
          if (links.has(alertId)) {
            return false;
          }
          links.set(alertId, caseId);
          return true;
        },
      },
    );

    expect(response.ok).toBe(true);
    if (!response.ok) {
      throw new Error(`unexpected conversion error: ${response.error.code}`);
    }

    expect(response.item.caseId).toBe("case-alert-1");
    expect(response.item.timelineSeed).toHaveLength(2);
    expect(response.item.timelineSeed[0].evidenceRef.refId).toBe("event:tenant-alpha:event-1:v4");
    expect(response.item.timelineSeed[1].citation).toEqual({
      refId: "artifact:tenant-alpha:artifact-2:v2",
      sourceVersion: 2,
      deepLink: "/tenants/tenant-alpha/artifacts/artifact-2",
    });
    expect(store.getCase("tenant-alpha", response.item.caseId)?.title).toBe("Suspicious process chain");
  });
});

describe("case command routes", () => {
  it("supports assign, note append, status transition, and escalation with append-only timeline tracking", () => {
    const store = createStore();
    const created = store.createCase({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      title: "Case workflow",
      actorUserId: "analyst-1",
    });

    const assigned = handleAssignCaseRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-1",
        expectedVersion: created.version,
        actorUserId: "lead-1",
        assignedToUserId: "analyst-2",
      },
      store,
    );
    expect(assigned.ok).toBe(true);
    if (!assigned.ok) {
      throw new Error(`unexpected assign error: ${assigned.error.code}`);
    }

    const noted = handleAddCaseNoteRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-1",
        expectedVersion: assigned.item.case.version,
        actorUserId: "analyst-2",
        noteBody: "Investigated outbound beaconing",
      },
      store,
    );
    expect(noted.ok).toBe(true);
    if (!noted.ok) {
      throw new Error(`unexpected note error: ${noted.error.code}`);
    }

    const transitioned = handleCaseStatusTransitionRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-1",
        expectedVersion: noted.item.case.version,
        actorUserId: "analyst-2",
        nextStatus: "investigating",
      },
      store,
    );
    expect(transitioned.ok).toBe(true);
    if (!transitioned.ok) {
      throw new Error(`unexpected status error: ${transitioned.error.code}`);
    }

    const escalated = handleEscalateCaseRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-1",
        expectedVersion: transitioned.item.case.version,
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
      store,
    );
    expect(escalated.ok).toBe(true);
    if (!escalated.ok) {
      throw new Error(`unexpected escalation error: ${escalated.error.code}`);
    }

    expect(escalated.item.case.status).toBe("escalated");
    expect(escalated.item.timeline.map((event) => event.eventType)).toEqual([
      "case_created",
      "case_assigned",
      "case_note_added",
      "case_status_changed",
      "case_escalated",
    ]);
  });

  it("enforces deterministic escalation validation errors", () => {
    const store = createStore();
    const created = store.createCase({
      tenantId: "tenant-alpha",
      caseId: "case-2",
      title: "Escalation error case",
      actorUserId: "analyst-1",
    });

    const response = handleEscalateCaseRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-2",
        expectedVersion: created.version,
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
      store,
    );

    expect(response).toEqual({
      ok: false,
      status: 400,
      error: {
        code: "CaseEscalationInvalid",
        message: "reason is required",
      },
    });
  });
});
