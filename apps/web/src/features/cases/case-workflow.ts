import { EvidenceRef } from "../../../../../services/case-service/src/domain/evidence-ref";
import { CaseTimelineEvent } from "../../../../../services/case-service/src/store/case-timeline-store";
import {
  CaseApiClient,
  CaseApiErrorEnvelope,
  CaseCommandItem,
  createCaseApiClient,
} from "./case-api-client";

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
      | "CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED"
      | "CASE_WORKFLOW_REQUEST_FAILED",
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
  version: number;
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

function createWorkflowError(error: CaseApiErrorEnvelope): CaseWorkflowError {
  if (error.error.code === "CaseStatusTransitionInvalid") {
    return new CaseWorkflowError("CASE_WORKFLOW_STATUS_INVALID_TRANSITION", error.error.message);
  }
  if (
    error.error.code === "CaseEscalationInvalid" ||
    (error.error.code === "CaseValidationFailed" && error.error.message.includes("required"))
  ) {
    return new CaseWorkflowError("CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED", error.error.message);
  }
  return new CaseWorkflowError(
    "CASE_WORKFLOW_REQUEST_FAILED",
    `${error.error.code}: ${error.error.message}`,
  );
}

function mapTimelineEvent(event: CaseTimelineEvent): CaseWorkflowTimelineEntry | null {
  if (event.eventType === "case_assigned") {
    return {
      eventType: "assigned",
      occurredAt: event.occurredAt,
      actorUserId: event.actorUserId,
      assignedToUserId: event.assignedToUserId,
    };
  }
  if (event.eventType === "case_note_added") {
    return {
      eventType: "note_added",
      occurredAt: event.occurredAt,
      actorUserId: event.actorUserId,
      noteBody: event.noteBody,
    };
  }
  if (event.eventType === "case_status_changed") {
    return {
      eventType: "status_changed",
      occurredAt: event.occurredAt,
      actorUserId: event.actorUserId,
      from: event.statusFrom,
      to: event.statusTo,
    };
  }
  if (event.eventType === "case_escalated") {
    return {
      eventType: "escalated",
      occurredAt: event.occurredAt,
      actorUserId: event.actorUserId,
      escalation: {
        reason: event.escalation.reason,
        targetSeverity: event.escalation.targetSeverity,
        destination: {
          owner: event.escalation.destination.owner,
          tier: event.escalation.destination.tier,
        },
      },
    };
  }
  return null;
}

function applyCaseCommandItem(
  state: CaseWorkflowState,
  item: CaseCommandItem,
): CaseWorkflowState {
  const persistedTimeline = item.timeline
    .map((entry) => mapTimelineEvent(entry))
    .filter((entry): entry is CaseWorkflowTimelineEntry => entry !== null);
  const conversionEvents = state.timeline.filter((entry) => entry.eventType === "converted_from_alert");

  return {
    ...state,
    status: item.case.status,
    ownerUserId: item.case.ownerUserId,
    version: item.case.version,
    timeline: [...conversionEvents, ...persistedTimeline],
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
    version: 0,
    status: "open",
    ownerUserId: null,
    timeline: [],
  };
}

export async function convertAlertToCaseWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    alertId: string;
    occurredAt: string;
    evidenceRefs: EvidenceRef[];
  },
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseWorkflowState> {
  const result = await apiClient.convertAlertToCase({
    tenantId: state.tenantId,
    alertId: input.alertId,
    actorUserId: input.actorUserId,
  });
  if (!result.ok) {
    throw createWorkflowError(result);
  }
  return {
    ...state,
    caseId: result.item.caseId,
    alertId: input.alertId,
    version: 1,
    timeline: [
      ...state.timeline,
      {
        eventType: "converted_from_alert",
        occurredAt: input.occurredAt,
        actorUserId: input.actorUserId,
        alertId: input.alertId,
        evidenceRefs: input.evidenceRefs.map((ref) => ({ ...ref })),
      },
    ],
  };
}

export async function assignCaseOwnerWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    assignedToUserId: string;
    expectedVersion?: number;
  },
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseWorkflowState> {
  const result = await apiClient.assignCase({
    tenantId: state.tenantId,
    caseId: state.caseId,
    expectedVersion: input.expectedVersion ?? state.version,
    actorUserId: input.actorUserId,
    assignedToUserId: input.assignedToUserId,
  });
  if (!result.ok) {
    throw createWorkflowError(result);
  }
  return applyCaseCommandItem(state, result.item);
}

export async function addCaseNoteWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    noteBody: string;
    expectedVersion?: number;
  },
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseWorkflowState> {
  const result = await apiClient.addCaseNote({
    tenantId: state.tenantId,
    caseId: state.caseId,
    expectedVersion: input.expectedVersion ?? state.version,
    actorUserId: input.actorUserId,
    noteBody: input.noteBody,
  });
  if (!result.ok) {
    throw createWorkflowError(result);
  }
  return applyCaseCommandItem(state, result.item);
}

export async function transitionCaseStatusWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    nextStatus: CaseWorkflowStatus;
    expectedVersion?: number;
  },
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseWorkflowState> {
  const result = await apiClient.transitionCaseStatus({
    tenantId: state.tenantId,
    caseId: state.caseId,
    expectedVersion: input.expectedVersion ?? state.version,
    actorUserId: input.actorUserId,
    nextStatus: input.nextStatus,
  });
  if (!result.ok) {
    throw createWorkflowError(result);
  }
  return applyCaseCommandItem(state, result.item);
}

export async function escalateCaseWorkflow(
  state: CaseWorkflowState,
  input: {
    actorUserId: string;
    expectedVersion?: number;
    escalation: CaseEscalationInput;
  },
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseWorkflowState> {
  const result = await apiClient.escalateCase({
    tenantId: state.tenantId,
    caseId: state.caseId,
    expectedVersion: input.expectedVersion ?? state.version,
    actorUserId: input.actorUserId,
    escalation: {
      reason: input.escalation.reason,
      targetSeverity: input.escalation.targetSeverity,
      destination: {
        owner: input.escalation.destination.owner,
        tier: input.escalation.destination.tier,
      },
    },
  });
  if (!result.ok) {
    throw createWorkflowError(result);
  }
  return applyCaseCommandItem(state, result.item);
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
