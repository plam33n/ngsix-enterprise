import { CaseDomainError, assertCaseStatus } from "../domain/case";
import {
  AddNoteInput,
  AssignmentInput,
  CaseRecord,
  CaseStoreNotFoundError,
  CaseStoreValidationError,
  CaseStoreVersionConflictError,
  EscalateCaseInput,
  InMemoryCaseStore,
  StatusChangeInput,
} from "../store/case-store";
import { CaseTimelineEvent } from "../store/case-timeline-store";

export interface CaseCommandError {
  ok: false;
  status: 400 | 404 | 409;
  error: {
    code:
      | "CaseNotFound"
      | "CaseVersionConflict"
      | "CaseValidationFailed"
      | "CaseStatusInvalid"
      | "CaseStatusTransitionInvalid"
      | "CaseEscalationInvalid";
    message: string;
  };
}

export interface CaseCommandSuccess {
  ok: true;
  item: {
    case: CaseRecord;
    timeline: CaseTimelineEvent[];
  };
}

export type CaseCommandResult = CaseCommandSuccess | CaseCommandError;

interface AssignCaseRequest
  extends Pick<AssignmentInput, "tenantId" | "caseId" | "expectedVersion" | "actorUserId" | "assignedToUserId"> {}
interface AddCaseNoteRequest
  extends Pick<AddNoteInput, "tenantId" | "caseId" | "expectedVersion" | "actorUserId" | "noteBody"> {}
interface CaseStatusTransitionRequest
  extends Pick<StatusChangeInput, "tenantId" | "caseId" | "expectedVersion" | "actorUserId"> {
  nextStatus: string;
}
interface EscalateCaseRequest extends EscalateCaseInput {}

function mapCaseCommandError(error: unknown): CaseCommandError {
  if (error instanceof CaseStoreNotFoundError) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "CaseNotFound",
        message: error.message,
      },
    };
  }
  if (error instanceof CaseStoreVersionConflictError) {
    return {
      ok: false,
      status: 409,
      error: {
        code: "CaseVersionConflict",
        message: error.message,
      },
    };
  }
  if (error instanceof CaseStoreValidationError) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "CaseValidationFailed",
        message: error.message,
      },
    };
  }
  if (error instanceof CaseDomainError) {
    if (error.code === "CASE_STATUS_INVALID") {
      return {
        ok: false,
        status: 400,
        error: {
          code: "CaseStatusInvalid",
          message: error.message,
        },
      };
    }
    if (error.code === "CASE_STATUS_TRANSITION_INVALID") {
      return {
        ok: false,
        status: 400,
        error: {
          code: "CaseStatusTransitionInvalid",
          message: error.message,
        },
      };
    }
    return {
      ok: false,
      status: 400,
      error: {
        code: "CaseEscalationInvalid",
        message: error.message,
      },
    };
  }

  throw error;
}

function buildCaseCommandSuccess(store: InMemoryCaseStore, tenantId: string, caseId: string): CaseCommandSuccess {
  const current = store.getCase(tenantId, caseId);
  if (!current) {
    throw new CaseStoreNotFoundError(caseId);
  }
  return {
    ok: true,
    item: {
      case: current,
      timeline: store.listTimeline(tenantId, caseId),
    },
  };
}

export function handleAssignCaseRequest(
  request: AssignCaseRequest,
  store: InMemoryCaseStore,
): CaseCommandResult {
  try {
    store.assignCase(request);
    return buildCaseCommandSuccess(store, request.tenantId, request.caseId);
  } catch (error) {
    return mapCaseCommandError(error);
  }
}

export function handleAddCaseNoteRequest(
  request: AddCaseNoteRequest,
  store: InMemoryCaseStore,
): CaseCommandResult {
  try {
    store.addNote(request);
    return buildCaseCommandSuccess(store, request.tenantId, request.caseId);
  } catch (error) {
    return mapCaseCommandError(error);
  }
}

export function handleCaseStatusTransitionRequest(
  request: CaseStatusTransitionRequest,
  store: InMemoryCaseStore,
): CaseCommandResult {
  try {
    assertCaseStatus(request.nextStatus);
    store.changeStatus({
      tenantId: request.tenantId,
      caseId: request.caseId,
      expectedVersion: request.expectedVersion,
      actorUserId: request.actorUserId,
      nextStatus: request.nextStatus,
    });
    return buildCaseCommandSuccess(store, request.tenantId, request.caseId);
  } catch (error) {
    return mapCaseCommandError(error);
  }
}

export function handleEscalateCaseRequest(
  request: EscalateCaseRequest,
  store: InMemoryCaseStore,
): CaseCommandResult {
  try {
    store.escalateCase(request);
    return buildCaseCommandSuccess(store, request.tenantId, request.caseId);
  } catch (error) {
    return mapCaseCommandError(error);
  }
}
