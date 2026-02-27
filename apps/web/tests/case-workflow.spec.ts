import { describe, expect, it } from "vitest";

import {
  CaseWorkflowError,
  addCaseNoteWorkflow,
  assignCaseOwnerWorkflow,
  buildCaseWorkflowViewModel,
  convertAlertToCaseWorkflow,
  createCaseWorkflowState,
  escalateCaseWorkflow,
  transitionCaseStatusWorkflow,
} from "../src/features/cases/case-workflow";
import { createEvidenceRef } from "../../../services/case-service/src/domain/evidence-ref";

describe("case workflow actions", () => {
  it("supports convert assign note status and escalate actions with append-only timeline rendering", () => {
    const evidence = createEvidenceRef({
      tenantId: "tenant-alpha",
      kind: "event",
      sourceId: "evt-1",
      sourceVersion: 2,
      capturedAt: "2026-02-27T00:00:00.000Z",
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
    });
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "case-1",
    });

    const converted = convertAlertToCaseWorkflow(initial, {
      actorUserId: "analyst-1",
      alertId: "alert-1",
      occurredAt: "2026-02-27T00:00:01.000Z",
      evidenceRefs: [evidence],
    });
    const assigned = assignCaseOwnerWorkflow(converted, {
      actorUserId: "lead-1",
      assignedToUserId: "analyst-2",
      occurredAt: "2026-02-27T00:00:02.000Z",
    });
    const noted = addCaseNoteWorkflow(assigned, {
      actorUserId: "analyst-2",
      noteBody: "Investigating outbound traffic",
      occurredAt: "2026-02-27T00:00:03.000Z",
    });
    const transitioned = transitionCaseStatusWorkflow(noted, {
      actorUserId: "analyst-2",
      nextStatus: "investigating",
      occurredAt: "2026-02-27T00:00:04.000Z",
    });
    const escalated = escalateCaseWorkflow(transitioned, {
      actorUserId: "lead-1",
      occurredAt: "2026-02-27T00:00:05.000Z",
      escalation: {
        reason: "Need tier2 support",
        targetSeverity: "critical",
        destination: {
          owner: "tier2-lead",
          tier: "tier2",
        },
      },
    });

    const view = buildCaseWorkflowViewModel(escalated);
    expect(view.status).toBe("escalated");
    expect(view.ownerUserId).toBe("analyst-2");
    expect(view.timeline.map((entry) => entry.eventType)).toEqual([
      "converted_from_alert",
      "assigned",
      "note_added",
      "status_changed",
      "status_changed",
      "escalated",
    ]);
    expect(view.timeline[0].evidenceLinks).toEqual([
      "/search?tenantId=tenant-alpha&eventIds=evt-1",
    ]);
    expect(view.timeline[5].summary).toBe("Escalated to tier2-lead/tier2");
  });

  it("emits deterministic invalid transition errors for UI messaging", () => {
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "case-2",
    });
    const closed = transitionCaseStatusWorkflow(initial, {
      actorUserId: "analyst-1",
      nextStatus: "closed",
      occurredAt: "2026-02-27T00:00:01.000Z",
    });

    expect(() =>
      transitionCaseStatusWorkflow(closed, {
        actorUserId: "analyst-1",
        nextStatus: "investigating",
        occurredAt: "2026-02-27T00:00:02.000Z",
      }),
    ).toThrowError(
      expect.objectContaining<CaseWorkflowError>({
        code: "CASE_WORKFLOW_STATUS_INVALID_TRANSITION",
        message: "Cannot transition case from closed to investigating",
      }),
    );
  });

  it("emits deterministic missing escalation field errors", () => {
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "case-3",
    });

    expect(() =>
      escalateCaseWorkflow(initial, {
        actorUserId: "lead-1",
        occurredAt: "2026-02-27T00:00:01.000Z",
        escalation: {
          reason: "",
          targetSeverity: "high",
          destination: {
            owner: "tier2-lead",
            tier: "",
          },
        },
      }),
    ).toThrowError(
      expect.objectContaining<CaseWorkflowError>({
        code: "CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED",
        message: "reason is required for escalation",
      }),
    );
  });
});
