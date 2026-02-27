import { describe, expect, it } from "vitest";

import { createEvidenceRef } from "../../case-service/src/domain/evidence-ref";
import { createAiAssistServiceServer } from "../src/server";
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

describe("ai-assist-service runtime route registration", () => {
  it("executes summary generation and regenerate flows through runtime request paths", async () => {
    const store = new InMemoryAiOutputStore({
      now: (() => {
        let tick = 0;
        return () => {
          tick += 1;
          return `2026-02-27T00:00:0${tick}.000Z`;
        };
      })(),
    });
    let includeArtifact = false;
    const server = createAiAssistServiceServer({
      store,
      snapshotCaseEvidence: () => ({
        tenantId: "tenant-alpha",
        caseId: "case-1",
        evidenceRefs: includeArtifact
          ? [
              buildEvidence(),
              createEvidenceRef({
                tenantId: "tenant-alpha",
                kind: "artifact",
                sourceId: "artifact-9",
                sourceVersion: 1,
                capturedAt: "2026-02-27T00:01:00.000Z",
                deepLink: "/tenants/tenant-alpha/artifacts/artifact-9",
              }),
            ]
          : [buildEvidence()],
      }),
      runSummaryModel: ({ evidenceRefs }) => ({
        whatHappened: "Suspicious command and outbound traffic observed.",
        impact: "Potential exfiltration path detected.",
        confidence: "high",
        evidenceRefs,
        uncertainty: {
          insufficientEvidence: false,
          explanation: "Correlated event evidence is available.",
        },
      }),
      runSuggestionsModel: ({ evidenceRefs }) => ({
        advisoryOnly: true,
        suggestions: [
          {
            action: "Isolate host and collect forensic package",
            rationale: "Contain suspected compromise and preserve evidence.",
            priority: 1,
            evidenceRefs,
          },
        ],
      }),
    });

    const generated = await server.handle({
      method: "POST",
      path: "/cases/case-1/ai-assist",
      body: {
        tenantId: "tenant-alpha",
        actorUserId: "analyst-1",
      },
    });

    expect(generated.status).toBe(200);
    expect(generated.body).toMatchObject({
      ok: true,
      item: {
        summary: { version: 1 },
        suggestions: { version: 1 },
      },
    });

    includeArtifact = true;
    const regenerated = await server.handle({
      method: "POST",
      path: "/cases/case-1/ai-assist",
      body: {
        tenantId: "tenant-alpha",
        actorUserId: "analyst-1",
        regenerate: true,
      },
    });

    expect(regenerated.status).toBe(200);
    expect(regenerated.body).toMatchObject({
      ok: true,
      item: {
        regenerate: true,
        summary: {
          version: 2,
          evidenceDeltaFromPrevious: {
            addedRefIds: ["artifact:tenant-alpha:artifact-9:v1"],
          },
        },
      },
    });
  });

  it("returns deterministic tenant mismatch error through runtime path", async () => {
    const server = createAiAssistServiceServer({
      store: new InMemoryAiOutputStore(),
      snapshotCaseEvidence: () => ({
        tenantId: "tenant-bravo",
        caseId: "case-1",
        evidenceRefs: [buildEvidence()],
      }),
      runSummaryModel: () => ({
        whatHappened: "irrelevant",
        impact: "irrelevant",
        confidence: "medium",
        evidenceRefs: [],
        uncertainty: {
          insufficientEvidence: true,
          explanation: "irrelevant",
        },
      }),
      runSuggestionsModel: () => ({
        advisoryOnly: true,
        suggestions: [
          {
            action: "irrelevant",
            rationale: "irrelevant",
            priority: 1,
            evidenceRefs: [],
          },
        ],
      }),
    });

    const response = await server.handle({
      method: "POST",
      path: "/cases/case-1/ai-assist",
      body: {
        tenantId: "tenant-alpha",
        actorUserId: "analyst-1",
      },
    });

    expect(response).toEqual({
      status: 403,
      body: {
        ok: false,
        status: 403,
        error: {
          code: "CaseAiAssistTenantMismatch",
          message: "case evidence snapshot is outside requested tenant/case scope",
        },
      },
    });
  });
});
