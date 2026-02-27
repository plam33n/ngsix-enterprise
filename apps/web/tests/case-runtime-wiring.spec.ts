import { describe, expect, it } from "vitest";

import { createCaseApiClient } from "../src/features/cases/case-api-client";
import {
  buildCaseAiAssistPanelViewModel,
  createCaseAiAssistPanelState,
  generateCaseAiAssistPanel,
  regenerateCaseAiAssistPanel,
} from "../src/features/cases/ai-assist-panel";
import {
  addCaseNoteWorkflow,
  assignCaseOwnerWorkflow,
  convertAlertToCaseWorkflow,
  createCaseWorkflowState,
  escalateCaseWorkflow,
  transitionCaseStatusWorkflow,
} from "../src/features/cases/case-workflow";
import { createEvidenceRef } from "../../../services/case-service/src/domain/evidence-ref";

describe("case runtime wiring client", () => {
  it("posts deterministic request payloads for case-service commands", async () => {
    const requests: Array<{ path: string; body: Record<string, unknown> }> = [];
    const client = createCaseApiClient({
      caseServiceBaseUrl: "/runtime/case-service",
      fetchImpl: async (path, init) => {
        requests.push({
          path,
          body: JSON.parse(init.body) as Record<string, unknown>,
        });
        return {
          status: 200,
          async json() {
            return {
              ok: true,
              item: {
                case: {
                  tenantId: "tenant-alpha",
                  caseId: "case-1",
                  title: "Case",
                  status: "open",
                  ownerUserId: null,
                  version: 1,
                  createdAt: "2026-02-27T00:00:01.000Z",
                  updatedAt: "2026-02-27T00:00:01.000Z",
                  lastEscalation: null,
                },
                timeline: [],
              },
            };
          },
        };
      },
    });

    await client.convertAlertToCase({
      tenantId: "tenant-alpha",
      alertId: "alert-9",
      actorUserId: "analyst-1",
    });
    await client.assignCase({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      expectedVersion: 1,
      actorUserId: "lead-1",
      assignedToUserId: "analyst-2",
    });
    await client.addCaseNote({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      expectedVersion: 2,
      actorUserId: "analyst-2",
      noteBody: "Investigating activity",
    });
    await client.transitionCaseStatus({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      expectedVersion: 3,
      actorUserId: "analyst-2",
      nextStatus: "investigating",
    });
    await client.escalateCase({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      expectedVersion: 4,
      actorUserId: "lead-1",
      escalation: {
        reason: "Need tier 2 support",
        targetSeverity: "critical",
        destination: {
          owner: "tier2-lead",
          tier: "tier2",
        },
      },
    });

    expect(requests.map((entry) => entry.path)).toEqual([
      "/runtime/case-service/alerts/alert-9/convert-case",
      "/runtime/case-service/cases/case-1/assign",
      "/runtime/case-service/cases/case-1/notes",
      "/runtime/case-service/cases/case-1/status",
      "/runtime/case-service/cases/case-1/escalate",
    ]);
    expect(requests[4]?.body).toEqual({
      tenantId: "tenant-alpha",
      expectedVersion: 4,
      actorUserId: "lead-1",
      payload: {
        reason: "Need tier 2 support",
        targetSeverity: "critical",
        destination: {
          owner: "tier2-lead",
          tier: "tier2",
        },
      },
    });
  });

  it("maps deterministic success and error payload envelopes", async () => {
    let count = 0;
    const client = createCaseApiClient({
      aiAssistServiceBaseUrl: "/runtime/ai-assist",
      fetchImpl: async () => {
        count += 1;
        if (count === 1) {
          return {
            status: 200,
            async json() {
              return {
                ok: true,
                item: {
                  tenantId: "tenant-alpha",
                  caseId: "case-1",
                  regenerate: false,
                  summary: {
                    version: 1,
                    generatedAt: "2026-02-27T00:00:01.000Z",
                    payload: {
                      whatHappened: "Suspicious command execution",
                      impact: "Potential compromise",
                      confidence: "high",
                      uncertainty: {
                        insufficientEvidence: false,
                        explanation: "Correlated evidence is present",
                      },
                      evidenceRefs: [],
                    },
                    evidenceRefs: [],
                    evidenceDeltaFromPrevious: {
                      addedRefIds: [],
                      removedRefIds: [],
                    },
                  },
                  suggestions: {
                    version: 1,
                    generatedAt: "2026-02-27T00:00:01.000Z",
                    payload: {
                      advisoryOnly: true,
                      suggestions: [],
                    },
                    evidenceRefs: [],
                    evidenceDeltaFromPrevious: {
                      addedRefIds: [],
                      removedRefIds: [],
                    },
                  },
                },
              };
            },
          };
        }
        return {
          status: 409,
          async json() {
            return {
              ok: false,
              status: 409,
              error: {
                code: "CaseVersionConflict",
                message: "case case-1 expected version 3, got 4",
              },
            };
          },
        };
      },
    });

    const generated = await client.generateCaseAiAssist({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      actorUserId: "analyst-1",
      regenerate: false,
    });
    const conflicted = await client.generateCaseAiAssist({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      actorUserId: "analyst-1",
      regenerate: true,
    });

    expect(generated).toMatchObject({
      ok: true,
      item: {
        caseId: "case-1",
        tenantId: "tenant-alpha",
        summary: {
          version: 1,
        },
      },
    });
    expect(conflicted).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "CaseVersionConflict",
        message: "case case-1 expected version 3, got 4",
      },
    });
  });

  it("wires generate and regenerate ai requests and hydrates version citation state from runtime payloads", async () => {
    const paths: string[] = [];
    let version = 1;
    const client = createCaseApiClient({
      aiAssistServiceBaseUrl: "/runtime/ai-assist",
      fetchImpl: async (path) => {
        paths.push(path);
        const currentVersion = version;
        version += 1;
        return {
          status: 200,
          async json() {
            return {
              ok: true,
              item: {
                tenantId: "tenant-alpha",
                caseId: "case-1",
                regenerate: currentVersion > 1,
                summary: {
                  version: currentVersion,
                  generatedAt: `2026-02-27T00:00:0${currentVersion}.000Z`,
                  payload: {
                    whatHappened: `Summary ${currentVersion}`,
                    impact: "Potential compromise",
                    confidence: "high",
                    uncertainty: {
                      insufficientEvidence: false,
                      explanation: "Correlated evidence is available.",
                    },
                    evidenceRefs: [
                      {
                        refId: "event:tenant-alpha:evt-1:v2",
                        sourceVersion: 2,
                        deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
                      },
                      ...(currentVersion > 1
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
                    ...(currentVersion > 1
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
                    addedRefIds:
                      currentVersion > 1 ? ["artifact:tenant-alpha:artifact-9:v1"] : [],
                    removedRefIds: [],
                  },
                },
                suggestions: {
                  version: currentVersion,
                  generatedAt: `2026-02-27T00:00:0${currentVersion}.000Z`,
                  payload: {
                    advisoryOnly: true,
                    suggestions: [
                      {
                        action: "Isolate host",
                        rationale: "Containment recommended",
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
                    addedRefIds:
                      currentVersion > 1 ? ["artifact:tenant-alpha:artifact-9:v1"] : [],
                    removedRefIds: [],
                  },
                },
              },
            };
          },
        };
      },
    });

    const initial = createCaseAiAssistPanelState({
      tenantId: "tenant-alpha",
      caseId: "case-1",
      regenerate: false,
      summary: {
        version: 0,
        generatedAt: "2026-02-27T00:00:00.000Z",
        payload: {
          whatHappened: "Seed summary",
          impact: "Pending",
          confidence: "low",
          uncertainty: {
            insufficientEvidence: true,
            explanation: "Seed",
          },
          evidenceRefs: [],
        },
        evidenceRefs: [],
        evidenceDeltaFromPrevious: {
          addedRefIds: [],
          removedRefIds: [],
        },
      },
      suggestions: {
        version: 0,
        generatedAt: "2026-02-27T00:00:00.000Z",
        payload: {
          advisoryOnly: true,
          suggestions: [],
        },
        evidenceRefs: [],
        evidenceDeltaFromPrevious: {
          addedRefIds: [],
          removedRefIds: [],
        },
      },
    });

    const generated = await generateCaseAiAssistPanel(initial, "analyst-1", client);
    const regenerated = await regenerateCaseAiAssistPanel(generated, "analyst-1", client);
    const view = buildCaseAiAssistPanelViewModel(regenerated);

    expect(paths).toEqual([
      "/runtime/ai-assist/cases/case-1/ai-assist",
      "/runtime/ai-assist/cases/case-1/ai-assist",
    ]);
    expect(view.selectedVersion).toBe(2);
    expect(view.citationDiff.addedRefIds).toEqual(["artifact:tenant-alpha:artifact-9:v1"]);
  });

  it("wires convert assign note status escalate workflow actions through runtime command posts", async () => {
    const paths: string[] = [];
    let version = 1;
    const client = createCaseApiClient({
      caseServiceBaseUrl: "/runtime/case-service",
      fetchImpl: async (path) => {
        paths.push(path);
        if (path.includes("/convert-case")) {
          return {
            status: 200,
            async json() {
              return {
                ok: true,
                item: {
                  tenantId: "tenant-alpha",
                  alertId: "alert-55",
                  caseId: "case-alert-55",
                },
              };
            },
          };
        }

        version += 1;
        return {
          status: 200,
          async json() {
            return {
              ok: true,
              item: {
                case: {
                  tenantId: "tenant-alpha",
                  caseId: "case-alert-55",
                  title: "Case",
                  status: path.includes("/escalate")
                    ? "escalated"
                    : path.includes("/status")
                      ? "investigating"
                      : "open",
                  ownerUserId: path.includes("/assign") ? "analyst-2" : "analyst-2",
                  version,
                  createdAt: "2026-02-27T00:00:01.000Z",
                  updatedAt: "2026-02-27T00:00:01.000Z",
                  lastEscalation: null,
                },
                timeline: [],
              },
            };
          },
        };
      },
    });

    const evidence = createEvidenceRef({
      tenantId: "tenant-alpha",
      kind: "event",
      sourceId: "evt-1",
      sourceVersion: 2,
      capturedAt: "2026-02-27T00:00:00.000Z",
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-1",
    });
    const initial = createCaseWorkflowState({
      tenantId: "tenant-alpha",
      caseId: "draft",
    });

    const converted = await convertAlertToCaseWorkflow(
      initial,
      {
        actorUserId: "analyst-1",
        alertId: "alert-55",
        occurredAt: "2026-02-27T00:00:01.000Z",
        evidenceRefs: [evidence],
      },
      client,
    );
    const assigned = await assignCaseOwnerWorkflow(
      converted,
      {
        actorUserId: "lead-1",
        assignedToUserId: "analyst-2",
      },
      client,
    );
    const noted = await addCaseNoteWorkflow(
      assigned,
      {
        actorUserId: "analyst-2",
        noteBody: "Investigating",
      },
      client,
    );
    const transitioned = await transitionCaseStatusWorkflow(
      noted,
      {
        actorUserId: "analyst-2",
        nextStatus: "investigating",
      },
      client,
    );
    const escalated = await escalateCaseWorkflow(
      transitioned,
      {
        actorUserId: "lead-1",
        escalation: {
          reason: "Need tier2 support",
          targetSeverity: "critical",
          destination: {
            owner: "tier2-lead",
            tier: "tier2",
          },
        },
      },
      client,
    );

    expect(paths).toEqual([
      "/runtime/case-service/alerts/alert-55/convert-case",
      "/runtime/case-service/cases/case-alert-55/assign",
      "/runtime/case-service/cases/case-alert-55/notes",
      "/runtime/case-service/cases/case-alert-55/status",
      "/runtime/case-service/cases/case-alert-55/escalate",
    ]);
    expect(escalated.status).toBe("escalated");
  });
});
