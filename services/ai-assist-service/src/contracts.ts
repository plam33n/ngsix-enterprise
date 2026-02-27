import { EvidenceRef, toEvidenceCitation } from "../../case-service/src/domain/evidence-ref";

export const AI_SUMMARY_CONFIDENCE = ["low", "medium", "high"] as const;
export type AiSummaryConfidence = (typeof AI_SUMMARY_CONFIDENCE)[number];

export interface AiEvidenceCitation {
  refId: string;
  sourceVersion: number;
  deepLink: string;
}

export interface AiSummaryUncertainty {
  insufficientEvidence: boolean;
  explanation: string;
}

export interface AiCaseSummary {
  whatHappened: string;
  impact: string;
  confidence: AiSummaryConfidence;
  evidenceRefs: AiEvidenceCitation[];
  uncertainty: AiSummaryUncertainty;
}

export interface AiSuggestionItem {
  action: string;
  rationale: string;
  priority: number;
  evidenceRefs: AiEvidenceCitation[];
}

export interface AiCaseSuggestions {
  advisoryOnly: true;
  suggestions: AiSuggestionItem[];
}

export class AiContractValidationError extends Error {
  constructor(
    readonly code:
      | "AI_SUMMARY_INVALID_SCHEMA"
      | "AI_SUMMARY_MISSING_CITATION"
      | "AI_SUMMARY_INVALID_UNCERTAINTY"
      | "AI_SUGGESTIONS_INVALID_SCHEMA"
      | "AI_SUGGESTIONS_MISSING_CITATION",
    message: string,
  ) {
    super(message);
    this.name = "AiContractValidationError";
  }
}

function normalizeNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new AiContractValidationError("AI_SUMMARY_INVALID_SCHEMA", `${field} must be a string`);
  }
  const normalized = value.trim();
  if (!normalized) {
    throw new AiContractValidationError("AI_SUMMARY_INVALID_SCHEMA", `${field} is required`);
  }
  return normalized;
}

function normalizeCitation(raw: unknown, field: string): AiEvidenceCitation {
  if (!raw || typeof raw !== "object") {
    throw new AiContractValidationError("AI_SUMMARY_INVALID_SCHEMA", `${field} must be an object`);
  }
  const entry = raw as Record<string, unknown>;
  const refId = normalizeNonEmptyString(entry.refId, `${field}.refId`);
  const deepLink = normalizeNonEmptyString(entry.deepLink, `${field}.deepLink`);
  if (!Number.isInteger(entry.sourceVersion) || (entry.sourceVersion as number) <= 0) {
    throw new AiContractValidationError(
      "AI_SUMMARY_INVALID_SCHEMA",
      `${field}.sourceVersion must be a positive integer`,
    );
  }
  return {
    refId,
    deepLink,
    sourceVersion: entry.sourceVersion as number,
  };
}

function normalizeCitations(raw: unknown, field: string): AiEvidenceCitation[] {
  if (!Array.isArray(raw)) {
    throw new AiContractValidationError("AI_SUMMARY_INVALID_SCHEMA", `${field} must be an array`);
  }
  if (raw.length === 0) {
    throw new AiContractValidationError("AI_SUMMARY_MISSING_CITATION", `${field} requires at least one citation`);
  }
  return raw.map((entry, index) => normalizeCitation(entry, `${field}[${index}]`));
}

export function validateAiCaseSummary(raw: unknown): AiCaseSummary {
  if (!raw || typeof raw !== "object") {
    throw new AiContractValidationError("AI_SUMMARY_INVALID_SCHEMA", "summary output must be an object");
  }
  const summary = raw as Record<string, unknown>;
  const confidence = normalizeNonEmptyString(summary.confidence, "summary.confidence");
  if (!AI_SUMMARY_CONFIDENCE.includes(confidence as AiSummaryConfidence)) {
    throw new AiContractValidationError(
      "AI_SUMMARY_INVALID_SCHEMA",
      `summary.confidence must be one of ${AI_SUMMARY_CONFIDENCE.join(", ")}`,
    );
  }
  const uncertainty = summary.uncertainty;
  if (!uncertainty || typeof uncertainty !== "object") {
    throw new AiContractValidationError(
      "AI_SUMMARY_INVALID_UNCERTAINTY",
      "summary.uncertainty must be an object",
    );
  }
  const uncertaintyEntry = uncertainty as Record<string, unknown>;
  if (typeof uncertaintyEntry.insufficientEvidence !== "boolean") {
    throw new AiContractValidationError(
      "AI_SUMMARY_INVALID_UNCERTAINTY",
      "summary.uncertainty.insufficientEvidence must be a boolean",
    );
  }
  const uncertaintyExplanation = normalizeNonEmptyString(
    uncertaintyEntry.explanation,
    "summary.uncertainty.explanation",
  );
  return {
    whatHappened: normalizeNonEmptyString(summary.whatHappened, "summary.whatHappened"),
    impact: normalizeNonEmptyString(summary.impact, "summary.impact"),
    confidence: confidence as AiSummaryConfidence,
    evidenceRefs: normalizeCitations(summary.evidenceRefs, "summary.evidenceRefs"),
    uncertainty: {
      insufficientEvidence: uncertaintyEntry.insufficientEvidence,
      explanation: uncertaintyExplanation,
    },
  };
}

function normalizeSuggestion(raw: unknown, index: number): AiSuggestionItem {
  if (!raw || typeof raw !== "object") {
    throw new AiContractValidationError(
      "AI_SUGGESTIONS_INVALID_SCHEMA",
      `suggestions[${index}] must be an object`,
    );
  }
  const item = raw as Record<string, unknown>;
  if (!Number.isInteger(item.priority) || (item.priority as number) <= 0) {
    throw new AiContractValidationError(
      "AI_SUGGESTIONS_INVALID_SCHEMA",
      `suggestions[${index}].priority must be a positive integer`,
    );
  }
  const evidenceRefs = normalizeCitations(item.evidenceRefs, `suggestions[${index}].evidenceRefs`);
  return {
    action: normalizeNonEmptyString(item.action, `suggestions[${index}].action`),
    rationale: normalizeNonEmptyString(item.rationale, `suggestions[${index}].rationale`),
    priority: item.priority as number,
    evidenceRefs,
  };
}

export function validateAiCaseSuggestions(raw: unknown): AiCaseSuggestions {
  if (!raw || typeof raw !== "object") {
    throw new AiContractValidationError(
      "AI_SUGGESTIONS_INVALID_SCHEMA",
      "suggestions output must be an object",
    );
  }
  const suggestions = raw as Record<string, unknown>;
  if (suggestions.advisoryOnly !== true) {
    throw new AiContractValidationError(
      "AI_SUGGESTIONS_INVALID_SCHEMA",
      "advisoryOnly must be true",
    );
  }
  if (!Array.isArray(suggestions.suggestions) || suggestions.suggestions.length === 0) {
    throw new AiContractValidationError(
      "AI_SUGGESTIONS_INVALID_SCHEMA",
      "suggestions must be a non-empty array",
    );
  }
  const normalized = suggestions.suggestions.map((entry, index) => normalizeSuggestion(entry, index));
  return {
    advisoryOnly: true,
    suggestions: normalized,
  };
}

export function toAiEvidenceCitations(evidenceRefs: EvidenceRef[]): AiEvidenceCitation[] {
  return evidenceRefs.map((ref) => toEvidenceCitation(ref));
}
