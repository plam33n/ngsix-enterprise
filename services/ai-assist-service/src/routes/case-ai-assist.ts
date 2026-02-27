import { EvidenceRef } from "../../../case-service/src/domain/evidence-ref";
import { toAiEvidenceCitations } from "../contracts";
import { generateCaseSummary } from "../summary";
import { generateCaseSuggestions } from "../suggestions";
import {
  InMemoryAiOutputStore,
  SuggestionsVersionRecord,
  SummaryVersionRecord,
} from "../store/ai-output-store";

export interface CaseAiAssistEvidenceSnapshot {
  tenantId: string;
  caseId: string;
  evidenceRefs: EvidenceRef[];
}

export interface CaseAiAssistRequest {
  tenantId: string;
  caseId: string;
  actorUserId: string;
  regenerate?: boolean;
}

export interface CaseAiAssistDependencies {
  store: InMemoryAiOutputStore;
  snapshotCaseEvidence: (
    input: Pick<CaseAiAssistRequest, "tenantId" | "caseId" | "actorUserId">,
  ) => Promise<CaseAiAssistEvidenceSnapshot> | CaseAiAssistEvidenceSnapshot;
  runSummaryModel: (input: {
    tenantId: string;
    caseId: string;
    actorUserId: string;
    evidenceRefs: ReturnType<typeof toAiEvidenceCitations>;
  }) => Promise<unknown> | unknown;
  runSuggestionsModel: (input: {
    tenantId: string;
    caseId: string;
    actorUserId: string;
    evidenceRefs: ReturnType<typeof toAiEvidenceCitations>;
  }) => Promise<unknown> | unknown;
}

export interface CaseAiAssistSuccess {
  ok: true;
  item: {
    caseId: string;
    tenantId: string;
    regenerate: boolean;
    summary: SummaryVersionRecord;
    suggestions: SuggestionsVersionRecord;
  };
}

export interface CaseAiAssistError {
  ok: false;
  status: 400 | 403;
  error: {
    code: "CaseAiAssistInvalidRequest" | "CaseAiAssistTenantMismatch";
    message: string;
  };
}

export type CaseAiAssistResult = CaseAiAssistSuccess | CaseAiAssistError;

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(`${field} is required`);
  }
  return normalized;
}

function cloneEvidenceRefs(evidenceRefs: EvidenceRef[]): EvidenceRef[] {
  return evidenceRefs.map((ref) => ({ ...ref }));
}

export async function handleCaseAiAssistRequest(
  request: CaseAiAssistRequest,
  dependencies: CaseAiAssistDependencies,
): Promise<CaseAiAssistResult> {
  const tenantId = request.tenantId.trim();
  const caseId = request.caseId.trim();
  const actorUserId = request.actorUserId.trim();
  if (!tenantId || !caseId || !actorUserId) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "CaseAiAssistInvalidRequest",
        message: "tenantId, caseId, and actorUserId are required",
      },
    };
  }

  const snapshot = await dependencies.snapshotCaseEvidence({
    tenantId,
    caseId,
    actorUserId,
  });
  if (snapshot.tenantId !== tenantId || snapshot.caseId !== caseId) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "CaseAiAssistTenantMismatch",
        message: "case evidence snapshot is outside requested tenant/case scope",
      },
    };
  }

  const evidenceRefs = cloneEvidenceRefs(snapshot.evidenceRefs);
  const summaryPayload = await generateCaseSummary({
    tenantId,
    caseId,
    evidenceRefs,
    runModel: (modelInput) =>
      dependencies.runSummaryModel({
        ...modelInput,
        actorUserId,
      }),
  });
  const suggestionsPayload = await generateCaseSuggestions({
    tenantId,
    caseId,
    evidenceRefs,
    runModel: (modelInput) =>
      dependencies.runSuggestionsModel({
        ...modelInput,
        actorUserId,
      }),
  });

  const citations = toAiEvidenceCitations(evidenceRefs);
  const summary = dependencies.store.appendSummaryVersion({
    tenantId: normalizeNonEmpty(tenantId, "tenantId"),
    caseId: normalizeNonEmpty(caseId, "caseId"),
    payload: summaryPayload,
    evidenceRefs: citations,
  });
  const suggestions = dependencies.store.appendSuggestionsVersion({
    tenantId,
    caseId,
    payload: suggestionsPayload,
    evidenceRefs: citations,
  });

  return {
    ok: true,
    item: {
      tenantId,
      caseId,
      regenerate: Boolean(request.regenerate),
      summary,
      suggestions,
    },
  };
}
