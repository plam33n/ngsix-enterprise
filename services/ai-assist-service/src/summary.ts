import { EvidenceRef } from "../../case-service/src/domain/evidence-ref";
import {
  AiCaseSummary,
  AiContractValidationError,
  AiEvidenceCitation,
  toAiEvidenceCitations,
  validateAiCaseSummary,
} from "./contracts";

export interface GenerateCaseSummaryInput {
  tenantId: string;
  caseId: string;
  evidenceRefs: EvidenceRef[];
  runModel: (input: {
    tenantId: string;
    caseId: string;
    evidenceRefs: AiEvidenceCitation[];
  }) => unknown | Promise<unknown>;
}

function assertCitationsBoundToSnapshot(
  citations: AiEvidenceCitation[],
  snapshot: AiEvidenceCitation[],
): void {
  const knownRefIds = new Set(snapshot.map((citation) => citation.refId));
  const unknown = citations.find((citation) => !knownRefIds.has(citation.refId));
  if (unknown) {
    throw new AiContractValidationError(
      "AI_SUMMARY_MISSING_CITATION",
      `summary citation ${unknown.refId} is not in the case evidence snapshot`,
    );
  }
}

export async function generateCaseSummary(input: GenerateCaseSummaryInput): Promise<AiCaseSummary> {
  const snapshotCitations = toAiEvidenceCitations(input.evidenceRefs);
  const raw = await input.runModel({
    tenantId: input.tenantId,
    caseId: input.caseId,
    evidenceRefs: snapshotCitations,
  });
  const validated = validateAiCaseSummary(raw);
  assertCitationsBoundToSnapshot(validated.evidenceRefs, snapshotCitations);
  return validated;
}
