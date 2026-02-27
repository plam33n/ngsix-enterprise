import { EvidenceRef } from "../../case-service/src/domain/evidence-ref";
import {
  AiCaseSuggestions,
  AiContractValidationError,
  AiEvidenceCitation,
  toAiEvidenceCitations,
  validateAiCaseSuggestions,
} from "./contracts";

export interface GenerateCaseSuggestionsInput {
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
      "AI_SUGGESTIONS_MISSING_CITATION",
      `suggestion citation ${unknown.refId} is not in the case evidence snapshot`,
    );
  }
}

export async function generateCaseSuggestions(input: GenerateCaseSuggestionsInput): Promise<AiCaseSuggestions> {
  const snapshotCitations = toAiEvidenceCitations(input.evidenceRefs);
  const raw = await input.runModel({
    tenantId: input.tenantId,
    caseId: input.caseId,
    evidenceRefs: snapshotCitations,
  });
  const validated = validateAiCaseSuggestions(raw);
  for (const suggestion of validated.suggestions) {
    assertCitationsBoundToSnapshot(suggestion.evidenceRefs, snapshotCitations);
  }
  return validated;
}
