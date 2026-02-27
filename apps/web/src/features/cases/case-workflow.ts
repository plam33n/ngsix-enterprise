import { EvidenceRef } from "../../../../../services/case-service/src/domain/evidence-ref";

export const CASE_WORKFLOW_STATUSES = [
  "open",
  "investigating",
  "waiting_external",
  "escalated",
  "closed",
] as const;

export type CaseWorkflowStatus = (typeof CASE_WORKFLOW_STATUSES)[number];

export interface CaseEscalationInput {
  reason: string;
  targetSeverity: "low" | "medium" | "high" | "critical";
  destination: {
    owner: string;
    tier: string;
  };
}

export class CaseWorkflowError extends Error {
  constructor(
    readonly code:
      | "CASE_WORKFLOW_STATUS_INVALID_TRANSITION"
      | "CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED",
    message: string,
  ) {
    super(message);
    this.name = "CaseWorkflowError";
  }
}

export type CaseWorkflowTimelineEntry =
  | {
      eventType: "converted_from_alert";
      occurredAt: string;
      actorUserId: string;
      alertId: string;
      evidenceRefs: EvidenceRef[];
    }
  | {
      eventType: "assigned";
      occurredAt: string;
      actorUserId: string;
      assignedToUserId: string;
    }
  | {
      eventType: "note_added";
      occurredAt: string;
      actorUserId: string;
      noteBody: string;
    }
  | {
      eventType: "status_changed";
      occurredAt: string;
      actorUserId: string;
      from: CaseWorkflowStatus;
      to: CaseWorkflowStatus;
    }
  | {
      eventType: "escalated";
      occurredAt: string;
      actorUserId: string;
      escalation: CaseEscalationInput;
    };

export interface CaseWorkflowState {
  tenantId: string;
  caseId: string;
  alertId: string | null;
  status: CaseWorkflowStatus;
  ownerUserId: string | null;
  timeline: CaseWorkflowTimelineEntry[];
}

export interface CaseWorkflowViewModel {
  caseId: string;
  status: CaseWorkflowStatus;
  ownerUserId: string | null;
  timeline: Array<{
    eventType: CaseWorkflowTimelineEntry["eventType"];
    occurredAt: string;
    summary: string;
    evidenceLinks: string[];
  }>;
}

function assertStatusTransition(
  current: CaseWorkflowStatus,
  next: CaseWorkflowStatus,
): void {
  const transitions: Record<CaseWorkflowStatus, CaseWorkflowStatus[]> = {
    open: ["investigating", "waiting_external", "escalated", "closed"],
    investigating: ["waiting_external", "escalated", "closed"],
    waiting_external: ["investigating", "escalated", "closed"],
    escalated: ["investigating", "waiting_external", "closed"],
    closed: [],
  };
  if (current === next) {
    return;
  }
  if (!transitions[current].includes(next)) {
    throw new CaseWorkflowError(
      "CASE_WORKFLOW_STATUS_INVALID_TRANSITION",
      `Cannot transition case from ${current} to ${next}`,
    );
  }
}

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new CaseWorkflowError(
      "CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED",
      `${field} is required for escalation`,
    );
  }
  return normalized;
}

function appendTimelineEntry(
  state: CaseWorkflowState,
  entry: CaseWorkflowTimelineEntry,
): CaseWorkflowState {
  return {
    ...state,
    timeline: [...state.timeline, entry],
  };
}

export function createCaseWorkflowState(input: {
  tenantId: string;
  caseId: string;
}): CaseWorkflowState {
  return {
    tenantId: input.tenantId,
    caseId: input.caseId,
    alertId: null,
    status: "open",
    ownerUserId: null,
    timeline: [],
  };
}

export function convertAlertToCaseWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    alertId: string;
    occurredAt: string;
    evidenceRefs: EvidenceRef[];
  },
): CaseWorkflowState {
  return appendTimelineEntry(
    {
      ...state,
      alertId: input.alertId,
    },
    {
      eventType: "converted_from_alert",
      occurredAt: input.occurredAt,
      actorUserId: input.actorUserId,
      alertId: input.alertId,
      evidenceRefs: input.evidenceRefs.map((ref) => ({ ...ref })),
    },
  );
}

export function assignCaseOwnerWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    assignedToUserId: string;
    occurredAt: string;
  },
): CaseWorkflowState {
  return appendTimelineEntry(
    {
      ...state,
      ownerUserId: input.assignedToUserId,
    },
    {
      eventType: "assigned",
      occurredAt: input.occurredAt,
      actorUserId: input.actorUserId,
      assignedToUserId: input.assignedToUserId,
    },
  );
}

export function addCaseNoteWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    noteBody: string;
    occurredAt: string;
  },
): CaseWorkflowState {
  return appendTimelineEntry(state, {
    eventType: "note_added",
    occurredAt: input.occurredAt,
    actorUserId: input.actorUserId,
    noteBody: input.noteBody,
  });
}

export function transitionCaseStatusWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    nextStatus: CaseWorkflowStatus;
    occurredAt: string;
  },
): CaseWorkflowState {
  assertStatusTransition(state.status, input.nextStatus);
  return appendTimelineEntry(
    {
      ...state,
      status: input.nextStatus,
    },
    {
      eventType: "status_changed",
      occurredAt: input.occurredAt,
      actorUserId: input.actorUserId,
      from: state.status,
      to: input.nextStatus,
    },
  );
}

export function escalateCaseWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    occurredAt: string;
    escalation: CaseEscalationInput;
  },
): CaseWorkflowState {
  const reason = normalizeNonEmpty(input.escalation.reason, "reason");
  const destinationOwner = normalizeNonEmpty(input.escalation.destination.owner, "destination.owner");
  const destinationTier = normalizeNonEmpty(input.escalation.destination.tier, "destination.tier");

  const next = transitionCaseStatusWorkflow(state, {
    actorUserId: input.actorUserId,
    nextStatus: "escalated",
    occurredAt: input.occurredAt,
  });

  return appendTimelineEntry(next, {
    eventType: "escalated",
    occurredAt: input.occurredAt,
    actorUserId: input.actorUserId,
    escalation: {
      reason,
      targetSeverity: input.escalation.targetSeverity,
      destination: {
        owner: destinationOwner,
        tier: destinationTier,
      },
    },
  });
}

export function buildCaseWorkflowViewModel(state: CaseWorkflowState): CaseWorkflowViewModel {
  return {
    caseId: state.caseId,
    status: state.status,
    ownerUserId: state.ownerUserId,
    timeline: state.timeline.map((entry) => {
      if (entry.eventType === "converted_from_alert") {
        return {
          eventType: entry.eventType,
          occurredAt: entry.occurredAt,
          summary: `Converted ${entry.alertId} into case`,
          evidenceLinks: entry.evidenceRefs.map((ref) => ref.deepLink),
        };
      }
      if (entry.eventType === "assigned") {
        return {
          eventType: entry.eventType,
          occurredAt: entry.occurredAt,
          summary: `Assigned to ${entry.assignedToUserId}`,
          evidenceLinks: [],
        };
      }
      if (entry.eventType === "note_added") {
        return {
          eventType: entry.eventType,
          occurredAt: entry.occurredAt,
          summary: entry.noteBody,
          evidenceLinks: [],
        };
      }
      if (entry.eventType === "status_changed") {
        return {
          eventType: entry.eventType,
          occurredAt: entry.occurredAt,
          summary: `Status ${entry.from} -> ${entry.to}`,
          evidenceLinks: [],
        };
      }
      return {
        eventType: entry.eventType,
        occurredAt: entry.occurredAt,
        summary: `Escalated to ${entry.escalation.destination.owner}/${entry.escalation.destination.tier}`,
        evidenceLinks: [],
      };
    }),
  };
}
