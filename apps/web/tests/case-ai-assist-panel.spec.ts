import { describe, expect, it } from "vitest";

import { CaseApiClient } from "../src/features/cases/case-api-client";
import {
  CaseAiAssistPanelError,
  applyCaseAiAssistResponse,
  buildCaseAiAssistGenerateRequest,
  buildCaseAiAssistPanelViewModel,
  createCaseAiAssistPanelState,
  generateCaseAiAssistPanel,
  regenerateCaseAiAssistPanel,
  selectCaseAiAssistVersion,
} from "../src/features/cases/ai-assist-panel";

function buildPayload(version: number, addedRefIds: string[], regenerate: boolean) {
  return {
    caseId: "case-1",
    tenantId: "tenant-alpha",
    regenerate,
    summary: {
      version,
      generatedAt: `2026-02-27T00:00:0${version}.000Z`,
      payload: {
        whatHappened: `Summary what happened v${version}`,
        impact: `Summary impact v${version}`,
        confidence: version > 1 ? "high" : "medium",
        uncertainty: {
          insufficientEvidence: version === 1,
          explanation:
            version === 1
              ? "Need additional artifact evidence."
              : "Evidence set now includes artifact corroboration.",
        },
        evidenceRefs: [
          {
            refId: "event:tenant-alpha:evt-1:v2",
            sourceVersion: 2,
            deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
          },
          ...(version > 1
            ? [
                {
                  refId: "artifact:tenant-alpha:artifact-9:v1",
                  sourceVersion: 1,
                  deepLink: "/tenants/tenant-alpha/artifacts/artifact-9",
                },
              ]
            : []),
        ],
      },
      evidenceRefs: [
        {
          refId: "event:tenant-alpha:evt-1:v2",
          sourceVersion: 2,
          deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
        },
        ...(version > 1
          ? [
              {
                refId: "artifact:tenant-alpha:artifact-9:v1",
                sourceVersion: 1,
                deepLink: "/tenants/tenant-alpha/artifacts/artifact-9",
              },
            ]
          : []),
      ],
      evidenceDeltaFromPrevious: {
        addedRefIds,
        removedRefIds: [],
      },
    },
    suggestions: {
      version,
      generatedAt: `2026-02-27T00:00:0${version}.000Z`,
      payload: {
        advisoryOnly: true as const,
        suggestions: [
          {
            action: "Isolate host and collect memory image",
            rationale: "Containment and volatile evidence capture are required.",
            priority: 1,
            evidenceRefs: [
              {
                refId: "event:tenant-alpha:evt-1:v2",
                sourceVersion: 2,
                deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
              },
            ],
          },
        ],
      },
      evidenceRefs: [
        {
          refId: "event:tenant-alpha:evt-1:v2",
          sourceVersion: 2,
          deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
        },
      ],
      evidenceDeltaFromPrevious: {
        addedRefIds,
        removedRefIds: [],
      },
    },
  };
}

function createAiAssistApiStub() {
  let version = 1;
  let includeArtifact = false;

  const api: CaseApiClient = {
    async generateCaseAiAssist(input) {
      const nextVersion = version;
      version += 1;
      const payload = buildPayload(
        nextVersion,
        includeArtifact ? ["artifact:tenant-alpha:artifact-9:v1"] : ["event:tenant-alpha:evt-1:v2"],
        input.regenerate,
      );
      includeArtifact = true;
      return {
        ok: true,
        item: payload,
      };
    },
    async convertAlertToCase() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in ai panel suite",
        },
      };
    },
    async assignCase() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in ai panel suite",
        },
      };
    },
    async addCaseNote() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in ai panel suite",
        },
      };
    },
    async transitionCaseStatus() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in ai panel suite",
        },
      };
    },
    async escalateCase() {
      return {
        ok: false,
        status: 501,
        error: {
          code: "Unsupported",
          message: "not used in ai panel suite",
        },
      };
    },
  };

  return api;
}

describe("case ai assist panel", () => {
  it("renders bounded summary sections and suggestion cards with evidence links", () => {
    const state = createCaseAiAssistPanelState(buildPayload(1, ["event:tenant-alpha:evt-1:v2"], false));
    const view = buildCaseAiAssistPanelViewModel(state);

    expect(view.summarySections.whatHappened).toBe("Summary what happened v1");
    expect(view.summarySections.impact).toBe("Summary impact v1");
    expect(view.summarySections.confidence).toBe("medium");
    expect(view.summarySections.evidenceRefs[0].deepLink).toBe(
      "/search?tenantId=tenant-alpha&eventIds=evt-1",
    );
    expect(view.suggestionCards[0]).toEqual(
      expect.objectContaining({
        action: "Isolate host and collect memory image",
        rationale: "Containment and volatile evidence capture are required.",
        priority: 1,
      }),
    );
    expect(view.autonomousActionsEnabled).toBe(false);
    expect(view.advisoryOnly).toBe(true);
  });

  it("supports regenerate and version selector with citation diff metadata", async () => {
    const initial = createCaseAiAssistPanelState(buildPayload(1, ["event:tenant-alpha:evt-1:v2"], false));
    const api = createAiAssistApiStub();

    const generated = await generateCaseAiAssistPanel(initial, "analyst-2", api);
    const afterRegenerate = await regenerateCaseAiAssistPanel(generated, "analyst-2", api);
    const latest = buildCaseAiAssistPanelViewModel(afterRegenerate);

    expect(latest.selectedVersion).toBe(2);
    expect(latest.citationDiff.addedRefIds).toEqual(["artifact:tenant-alpha:artifact-9:v1"]);
    expect(latest.availableVersions.map((entry) => entry.version)).toEqual([2, 1]);

    const selectedV1 = selectCaseAiAssistVersion(afterRegenerate, 1);
    const previous = buildCaseAiAssistPanelViewModel(selectedV1);
    expect(previous.selectedVersion).toBe(1);
    expect(previous.summarySections.whatHappened).toBe("Summary what happened v1");
  });

  it("builds explicit on-demand generate requests with regenerate toggle", () => {
    const state = createCaseAiAssistPanelState(buildPayload(1, ["event:tenant-alpha:evt-1:v2"], false));

    expect(buildCaseAiAssistGenerateRequest(state, "analyst-2", false)).toEqual({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      actorUserId: "analyst-2",
      regenerate: false,
    });
    expect(buildCaseAiAssistGenerateRequest(state, "analyst-2", true)).toEqual({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      actorUserId: "analyst-2",
      regenerate: true,
    });
  });

  it("surfaces deterministic error envelopes for generate/regenerate request failures", async () => {
    const state = createCaseAiAssistPanelState(buildPayload(1, ["event:tenant-alpha:evt-1:v2"], false));
    const api: CaseApiClient = {
      async generateCaseAiAssist() {
        return {
          ok: false,
          status: 403,
          error: {
            code: "CaseAiAssistTenantMismatch",
            message: "case evidence snapshot is outside requested tenant/case scope",
          },
        };
      },
      async convertAlertToCase() {
        return {
          ok: false,
          status: 501,
          error: { code: "Unsupported", message: "unused" },
        };
      },
      async assignCase() {
        return {
          ok: false,
          status: 501,
          error: { code: "Unsupported", message: "unused" },
        };
      },
      async addCaseNote() {
        return {
          ok: false,
          status: 501,
          error: { code: "Unsupported", message: "unused" },
        };
      },
      async transitionCaseStatus() {
        return {
          ok: false,
          status: 501,
          error: { code: "Unsupported", message: "unused" },
        };
      },
      async escalateCase() {
        return {
          ok: false,
          status: 501,
          error: { code: "Unsupported", message: "unused" },
        };
      },
    };

    await expect(generateCaseAiAssistPanel(state, "analyst-2", api)).rejects.toThrowError(
      expect.objectContaining<CaseAiAssistPanelError>({
        code: "CASE_AI_ASSIST_REQUEST_FAILED",
      }),
    );
  });
});
