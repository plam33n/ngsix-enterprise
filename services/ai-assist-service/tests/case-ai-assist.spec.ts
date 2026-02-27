import { describe, expect, it } from "vitest";

import { createEvidenceRef } from "../../case-service/src/domain/evidence-ref";
import {
  AiContractValidationError,
  toAiEvidenceCitations,
  validateAiCaseSuggestions,
  validateAiCaseSummary,
} from "../src/contracts";
import { handleCaseAiAssistRequest } from "../src/routes/case-ai-assist";
import { InMemoryAiOutputStore } from "../src/store/ai-output-store";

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

describe("case ai assist route pipeline", () => {
  it("generates summary and suggestion outputs from case evidence snapshot only", async () => {
    const store = new InMemoryAiOutputStore({
      now: (() => {
        let tick = 0;
        return () => {
          tick += 1;
          return `2026-02-27T00:00:0${tick}.000Z`;
        };
      })(),
    });
    const evidence = buildEvidence();
    const response = await handleCaseAiAssistRequest(
      {
        tenantId: "tenant-alpha",
        caseId: "case-1",
        actorUserId: "analyst-1",
      },
      {
        store,
        snapshotCaseEvidence: () => ({
          tenantId: "tenant-alpha",
          caseId: "case-1",
          evidenceRefs: [evidence],
        }),
        runSummaryModel: ({ evidenceRefs }) => ({
          whatHappened: "Suspicious command and outbound traffic observed.",
          impact: "Possible credential access and exfiltration attempt.",
          confidence: "high",
          evidenceRefs,
          uncertainty: {
            insufficientEvidence: false,
            explanation: "Correlated process and network evidence available.",
          },
        }),
        runSuggestionsModel: ({ evidenceRefs }) => ({
          advisoryOnly: true,
          suggestions: [
            {
              action: "Isolate host and acquire memory sample",
              rationale: "Contain potential lateral movement and capture volatile indicators.",
              priority: 1,
              evidenceRefs,
            },
          ],
        }),
      },
    );

    expect(response.ok).toBe(true);
    if (!response.ok) {
      throw new Error(`unexpected route error: ${response.error.code}`);
    }

    expect(response.item.summary.version).toBe(1);
    expect(response.item.suggestions.version).toBe(1);
    expect(response.item.summary.evidenceRefs[0].refId).toBe("event:tenant-alpha:evt-1:v2");
    expect(response.item.suggestions.payload.advisoryOnly).toBe(true);
  });

  it("supports regenerate by writing immutable new versions with evidence delta metadata", async () => {
    let snapshotVersion = 1;
    const store = new InMemoryAiOutputStore();
    const baseEvidence = buildEvidence();
    const secondEvidence = createEvidenceRef({
      tenantId: "tenant-alpha",
      kind: "artifact",
      sourceId: "artifact-9",
      sourceVersion: 1,
      capturedAt: "2026-02-27T00:01:00.000Z",
      deepLink: "/tenants/tenant-alpha/artifacts/artifact-9",
    });

    const run = async (regenerate: boolean) =>
      handleCaseAiAssistRequest(
        {
          tenantId: "tenant-alpha",
          caseId: "case-2",
          actorUserId: "analyst-2",
          regenerate,
        },
        {
          store,
          snapshotCaseEvidence: () => ({
            tenantId: "tenant-alpha",
            caseId: "case-2",
            evidenceRefs: snapshotVersion === 1 ? [baseEvidence] : [baseEvidence, secondEvidence],
          }),
          runSummaryModel: ({ evidenceRefs }) => ({
            whatHappened: "AI summary",
            impact: "Impact summary",
            confidence: "medium",
            evidenceRefs,
            uncertainty: {
              insufficientEvidence: snapshotVersion === 1,
              explanation:
                snapshotVersion === 1
                  ? "Additional artifact confirmation pending."
                  : "Artifact evidence now supports behavior chain.",
            },
          }),
          runSuggestionsModel: ({ evidenceRefs }) => ({
            advisoryOnly: true,
            suggestions: [
              {
                action: "Collect artifact and verify destination",
                rationale: "Evidence supports suspicious outbound connection.",
                priority: 1,
                evidenceRefs,
              },
            ],
          }),
        },
      );

    const first = await run(false);
    snapshotVersion = 2;
    const second = await run(true);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!second.ok) {
      throw new Error(`unexpected regenerate error: ${second.error.code}`);
    }

    expect(second.item.summary.version).toBe(2);
    expect(second.item.suggestions.version).toBe(2);
    expect(second.item.summary.evidenceDeltaFromPrevious.addedRefIds).toEqual([
      "artifact:tenant-alpha:artifact-9:v1",
    ]);
    expect(second.item.suggestions.evidenceDeltaFromPrevious.addedRefIds).toEqual([
      "artifact:tenant-alpha:artifact-9:v1",
    ]);
    expect(second.item.regenerate).toBe(true);
  });
});
