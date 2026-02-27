import { describe, expect, it } from "vitest";

import { createEvidenceRef } from "../../case-service/src/domain/evidence-ref";
import {
  AiContractValidationError,
  toAiEvidenceCitations,
  validateAiCaseSuggestions,
  validateAiCaseSummary,
} from "../src/contracts";

function buildEvidence() {
  return createEvidenceRef({
    tenantId: "tenant-alpha",
    kind: "event",
    sourceId: "evt-1",
    sourceVersion: 2,
    capturedAt: "2026-02-27T00:00:00.000Z",
    deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
  });
}

describe("ai assist summary schema", () => {
  it("validates deterministic summary schema with citation coverage", () => {
    const citations = toAiEvidenceCitations([buildEvidence()]);
    const validated = validateAiCaseSummary({
      whatHappened: "Suspicious process spawned outbound curl execution.",
      impact: "Potential data exfiltration path from workstation host-22.",
      confidence: "high",
      evidenceRefs: citations,
      uncertainty: {
        insufficientEvidence: false,
        explanation: "Multiple corroborating event refs are present.",
      },
    });

    expect(validated.evidenceRefs).toHaveLength(1);
    expect(validated.uncertainty.insufficientEvidence).toBe(false);
  });

  it("rejects summary payloads missing citation evidence refs", () => {
    expect(() =>
      validateAiCaseSummary({
        whatHappened: "Description",
        impact: "Impact",
        confidence: "medium",
        evidenceRefs: [],
        uncertainty: {
          insufficientEvidence: false,
          explanation: "Reasoning present",
        },
      }),
    ).toThrowError(
      expect.objectContaining<AiContractValidationError>({
        code: "AI_SUMMARY_MISSING_CITATION",
      }),
    );
  });

  it("enforces explicit uncertainty contract shape", () => {
    const citations = toAiEvidenceCitations([buildEvidence()]);
    expect(() =>
      validateAiCaseSummary({
        whatHappened: "Description",
        impact: "Impact",
        confidence: "low",
        evidenceRefs: citations,
        uncertainty: {
          insufficientEvidence: "yes",
          explanation: "",
        },
      }),
    ).toThrowError(
      expect.objectContaining<AiContractValidationError>({
        code: "AI_SUMMARY_INVALID_UNCERTAINTY",
      }),
    );
  });
});

describe("ai assist suggestion citation schema", () => {
  it("requires citation references on every suggestion item", () => {
    const citations = toAiEvidenceCitations([buildEvidence()]);
    const validated = validateAiCaseSuggestions({
      advisoryOnly: true,
      suggestions: [
        {
          action: "Isolate endpoint host-22",
          rationale: "Host generated suspicious outbound process chain.",
          priority: 1,
          evidenceRefs: citations,
        },
      ],
    });

    expect(validated.suggestions[0].priority).toBe(1);
  });

  it("rejects suggestion item without evidence citations", () => {
    expect(() =>
      validateAiCaseSuggestions({
        advisoryOnly: true,
        suggestions: [
          {
            action: "Reset credentials",
            rationale: "Potential compromise",
            priority: 2,
            evidenceRefs: [],
          },
        ],
      }),
    ).toThrowError(
      expect.objectContaining<AiContractValidationError>({
        code: "AI_SUMMARY_MISSING_CITATION",
      }),
    );
  });
});
