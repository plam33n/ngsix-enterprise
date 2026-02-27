import type { CaseRecord } from "../../../../../services/case-service/src/store/case-store";
import type { CaseTimelineEvent } from "../../../../../services/case-service/src/store/case-timeline-store";
import type { CaseAiAssistResponsePayload } from "./ai-assist-panel";
import type { CaseEscalationInput, CaseWorkflowStatus } from "./case-workflow";

export interface CaseApiErrorEnvelope {
  ok: false;
  status: number;
  error: {
    code: string;
    message: string;
  };
}

export interface CaseApiSuccessEnvelope<TItem> {
  ok: true;
  item: TItem;
}

export type CaseApiResult<TItem> = CaseApiSuccessEnvelope<TItem> | CaseApiErrorEnvelope;

export interface ConvertAlertCaseItem {
  tenantId: string;
  alertId: string;
  caseId: string;
}

export interface CaseCommandItem {
  case: CaseRecord;
  timeline: CaseTimelineEvent[];
}

type HttpMethod = "POST";

interface FetchLikeResponse {
  status: number;
  json(): Promise<unknown>;
}

type FetchLike = (
  input: string,
  init: {
    method: HttpMethod;
    headers: Record<string, string>;
    body: string;
  },
) => Promise<FetchLikeResponse>;

interface CaseApiClientOptions {
  caseServiceBaseUrl?: string;
  aiAssistServiceBaseUrl?: string;
  fetchImpl?: FetchLike;
}

export interface CaseApiClient {
  convertAlertToCase(input: {
    tenantId: string;
    alertId: string;
    actorUserId: string;
  }): Promise<CaseApiResult<ConvertAlertCaseItem>>;
  assignCase(input: {
    tenantId: string;
    caseId: string;
    expectedVersion: number;
    actorUserId: string;
    assignedToUserId: string;
  }): Promise<CaseApiResult<CaseCommandItem>>;
  addCaseNote(input: {
    tenantId: string;
    caseId: string;
    expectedVersion: number;
    actorUserId: string;
    noteBody: string;
  }): Promise<CaseApiResult<CaseCommandItem>>;
  transitionCaseStatus(input: {
    tenantId: string;
    caseId: string;
    expectedVersion: number;
    actorUserId: string;
    nextStatus: CaseWorkflowStatus;
  }): Promise<CaseApiResult<CaseCommandItem>>;
  escalateCase(input: {
    tenantId: string;
    caseId: string;
    expectedVersion: number;
    actorUserId: string;
    escalation: CaseEscalationInput;
  }): Promise<CaseApiResult<CaseCommandItem>>;
  generateCaseAiAssist(input: {
    tenantId: string;
    caseId: string;
    actorUserId: string;
    regenerate: boolean;
  }): Promise<CaseApiResult<CaseAiAssistResponsePayload>>;
}

function normalizeError(status: number, code: string, message: string): CaseApiErrorEnvelope {
  return {
    ok: false,
    status,
    error: {
      code,
      message,
    },
  };
}

function isEnvelope(value: unknown): value is { ok: boolean } {
  return Boolean(value) && typeof value === "object" && "ok" in value;
}

function ensureApiResult<TItem>(status: number, payload: unknown): CaseApiResult<TItem> {
  if (!isEnvelope(payload)) {
    return normalizeError(
      status,
      "CASE_API_INVALID_RESPONSE",
      "service returned invalid response envelope",
    );
  }
  if (payload.ok) {
    const maybeItem = payload as { ok: true; item?: TItem };
    if (!("item" in maybeItem)) {
      return normalizeError(
        status,
        "CASE_API_INVALID_RESPONSE",
        "service response is missing success item payload",
      );
    }
    return {
      ok: true,
      item: maybeItem.item as TItem,
    };
  }

  const failed = payload as {
    ok: false;
    error?: { code?: string; message?: string };
    status?: number;
  };
  return normalizeError(
    typeof failed.status === "number" ? failed.status : status,
    failed.error?.code ?? "CASE_API_REQUEST_FAILED",
    failed.error?.message ?? "service request failed",
  );
}

async function postEnvelope<TItem>(
  fetchImpl: FetchLike,
  path: string,
  body: Record<string, unknown>,
): Promise<CaseApiResult<TItem>> {
  try {
    const response = await fetchImpl(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    return ensureApiResult<TItem>(response.status, payload);
  } catch (error) {
    return normalizeError(
      0,
      "CASE_API_NETWORK_ERROR",
      error instanceof Error ? error.message : "network request failed",
    );
  }
}

export function createCaseApiClient(options: CaseApiClientOptions = {}): CaseApiClient {
  const caseServiceBaseUrl = options.caseServiceBaseUrl ?? "/case-service";
  const aiAssistServiceBaseUrl = options.aiAssistServiceBaseUrl ?? "/ai-assist-service";
  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);

  return {
    convertAlertToCase(input) {
      return postEnvelope(fetchImpl, `${caseServiceBaseUrl}/alerts/${input.alertId}/convert-case`, {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
      });
    },
    assignCase(input) {
      return postEnvelope(fetchImpl, `${caseServiceBaseUrl}/cases/${input.caseId}/assign`, {
        tenantId: input.tenantId,
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        assignedToUserId: input.assignedToUserId,
      });
    },
    addCaseNote(input) {
      return postEnvelope(fetchImpl, `${caseServiceBaseUrl}/cases/${input.caseId}/notes`, {
        tenantId: input.tenantId,
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        noteBody: input.noteBody,
      });
    },
    transitionCaseStatus(input) {
      return postEnvelope(fetchImpl, `${caseServiceBaseUrl}/cases/${input.caseId}/status`, {
        tenantId: input.tenantId,
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        nextStatus: input.nextStatus,
      });
    },
    escalateCase(input) {
      return postEnvelope(fetchImpl, `${caseServiceBaseUrl}/cases/${input.caseId}/escalate`, {
        tenantId: input.tenantId,
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        payload: input.escalation,
      });
    },
    generateCaseAiAssist(input) {
      return postEnvelope(fetchImpl, `${aiAssistServiceBaseUrl}/cases/${input.caseId}/ai-assist`, {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        regenerate: input.regenerate,
      });
    },
  };
}
