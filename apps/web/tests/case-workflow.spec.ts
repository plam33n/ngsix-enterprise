import { describe, expect, it } from "vitest";

import { CaseApiClient } from "../src/features/cases/case-api-client";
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
import { InMemoryCaseStore } from "../../../services/case-service/src/store/case-store";

function createWorkflowApiStub(): CaseApiClient {
  const store = new InMemoryCaseStore({
    now: (() => {
      let tick = 0;
      return () => {
        tick += 1;
        return `2026-02-27T00:00:0${tick}.000Z`;
      };
    })(),
  });

  return {
    async convertAlertToCase(input) {
      store.createCase({
        tenantId: input.tenantId,
        caseId: `case-${input.alertId}`,
        title: `Case for ${input.alertId}`,
        actorUserId: input.actorUserId,
      });
      return {
        ok: true,
        item: {
          tenantId: input.tenantId,
          alertId: input.alertId,
          caseId: `case-${input.alertId}`,
        },
      };
    },
    async assignCase(input) {
      try {
        store.assignCase(input);
        const item = store.getCase(input.tenantId, input.caseId);
        if (!item) {
          return {
            ok: false,
            status: 404,
            error: {
              code: "CaseNotFound",
              message: `case ${input.caseId} was not found`,
            },
          };
        }
        return {
          ok: true,
          item: {
            case: item,
            timeline: store.listTimeline(input.tenantId, input.caseId),
          },
        };
      } catch (error) {
        return {
          ok: false,
          status: 409,
          error: {
            code: "CaseVersionConflict",
            message: error instanceof Error ? error.message : "failed",
          },
        };
      }
    },
    async addCaseNote(input) {
      store.addNote(input);
      return {
        ok: true,
        item: {
          case: store.getCase(input.tenantId, input.caseId)!,
          timeline: store.listTimeline(input.tenantId, input.caseId),
        },
      };
    },
    async transitionCaseStatus(input) {
      try {
        store.changeStatus({
          tenantId: input.tenantId,
          caseId: input.caseId,
          expectedVersion: input.expectedVersion,
          actorUserId: input.actorUserId,
          nextStatus: input.nextStatus,
        });
        return {
          ok: true,
          item: {
            case: store.getCase(input.tenantId, input.caseId)!,
            timeline: store.listTimeline(input.tenantId, input.caseId),
          },
        };
      } catch (error) {
        return {
          ok: false,
          status: 400,
          error: {
            code: "CaseStatusTransitionInvalid",
            message: error instanceof Error ? error.message : "invalid transition",
          },
        };
      }
    },
    async escalateCase(input) {
      try {
        store.escalateCase({
          tenantId: input.tenantId,
          caseId: input.caseId,
          expectedVersion: input.expectedVersion,
          actorUserId: input.actorUserId,
          payload: input.escalation,
        });
        return {
          ok: true,
          item: {
            case: store.getCase(input.tenantId, input.caseId)!,
            timeline: store.listTimeline(input.tenantId, input.caseId),
          },
        };
      } catch (error) {
        return {
          ok: false,
          status: 400,
          error: {
            code: "CaseEscalationInvalid",
            message: error instanceof Error ? error.message : "invalid escalation",
          },
        };
      }
    },
    async generateCaseAiAssist() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in workflow suite",
        },
      };
    },
  };
}

describe("case workflow actions", () => {
  it("supports convert assign note status and escalate actions with runtime-backed timeline rendering", async () => {
    const api = createWorkflowApiStub();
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

    const converted = await convertAlertToCaseWorkflow(
      initial,
      {
        actorUserId: "analyst-1",
        alertId: "alert-1",
        occurredAt: "2026-02-27T00:00:01.000Z",
        evidenceRefs: [evidence],
      },
      api,
    );
    const assigned = await assignCaseOwnerWorkflow(
      converted,
      {
        actorUserId: "lead-1",
        assignedToUserId: "analyst-2",
      },
      api,
    );
    const noted = await addCaseNoteWorkflow(
      assigned,
      {
        actorUserId: "analyst-2",
        noteBody: "Investigating outbound traffic",
      },
      api,
    );
    const transitioned = await transitionCaseStatusWorkflow(
      noted,
      {
        actorUserId: "analyst-2",
        nextStatus: "investigating",
      },
      api,
    );
    const escalated = await escalateCaseWorkflow(
      transitioned,
      {
        actorUserId: "lead-1",
        escalation: {
          reason: "Need tier2 support",
          targetSeverity: "critical",
          destination: {
            owner: "tier2-lead",
            tier: "tier2",
          },
        },
      },
      api,
    );

    const view = buildCaseWorkflowViewModel(escalated);
    expect(view.status).toBe("escalated");
    expect(view.ownerUserId).toBe("analyst-2");
    expect(view.timeline.map((entry) => entry.eventType)).toEqual([
      "converted_from_alert",
      "assigned",
      "note_added",
      "status_changed",
      "escalated",
    ]);
    expect(view.timeline[0].evidenceLinks).toEqual([
      "/search?tenantId=tenant-alpha&eventIds=evt-1",
    ]);
    expect(view.timeline[4].summary).toBe("Escalated to tier2-lead/tier2");
  });

  it("emits deterministic invalid transition errors for UI messaging from runtime responses", async () => {
    const api = createWorkflowApiStub();
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "case-2",
    });
    const converted = await convertAlertToCaseWorkflow(
      initial,
      {
        actorUserId: "analyst-1",
        alertId: "alert-2",
        occurredAt: "2026-02-27T00:00:01.000Z",
        evidenceRefs: [],
      },
      api,
    );
    const closed = await transitionCaseStatusWorkflow(
      converted,
      {
        actorUserId: "analyst-1",
        nextStatus: "closed",
      },
      api,
    );

    await expect(
      transitionCaseStatusWorkflow(
        closed,
        {
          actorUserId: "analyst-1",
          nextStatus: "investigating",
        },
        api,
      ),
    ).rejects.toThrowError(
      expect.objectContaining<CaseWorkflowError>({
        code: "CASE_WORKFLOW_STATUS_INVALID_TRANSITION",
      }),
    );
  });

  it("emits deterministic missing escalation field errors from runtime responses", async () => {
    const api = createWorkflowApiStub();
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "case-3",
    });
    const converted = await convertAlertToCaseWorkflow(
      initial,
      {
        actorUserId: "analyst-1",
        alertId: "alert-3",
        occurredAt: "2026-02-27T00:00:01.000Z",
        evidenceRefs: [],
      },
      api,
    );

    await expect(
      escalateCaseWorkflow(
        converted,
        {
          actorUserId: "lead-1",
          escalation: {
            reason: "",
            targetSeverity: "high",
            destination: {
              owner: "tier2-lead",
              tier: "",
            },
          },
        },
        api,
      ),
    ).rejects.toThrowError(
      expect.objectContaining<CaseWorkflowError>({
        code: "CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED",
      }),
    );
  });
});
