import {
  CaseApiClient,
  CaseApiErrorEnvelope,
  createCaseApiClient,
} from "./case-api-client";

export interface AiAssistCitationView {
  refId: string;
  sourceVersion: number;
  deepLink: string;
}

export interface AiAssistSummaryPayload {
  whatHappened: string;
  impact: string;
  confidence: "low" | "medium" | "high";
  uncertainty: {
    insufficientEvidence: boolean;
    explanation: string;
  };
  evidenceRefs: AiAssistCitationView[];
}

export interface AiAssistSuggestionPayload {
  action: string;
  rationale: string;
  priority: number;
  evidenceRefs: AiAssistCitationView[];
}

export interface AiAssistVersionRecord<TPayload> {
  version: number;
  generatedAt: string;
  payload: TPayload;
  evidenceRefs: AiAssistCitationView[];
  evidenceDeltaFromPrevious: {
    addedRefIds: string[];
    removedRefIds: string[];
  };
}

export interface CaseAiAssistResponsePayload {
  caseId: string;
  tenantId: string;
  regenerate: boolean;
  summary: AiAssistVersionRecord<AiAssistSummaryPayload>;
  suggestions: AiAssistVersionRecord<{
    advisoryOnly: true;
    suggestions: AiAssistSuggestionPayload[];
  }>;
}

export interface CaseAiAssistPanelState {
  caseId: string;
  tenantId: string;
  summaryVersions: AiAssistVersionRecord<AiAssistSummaryPayload>[];
  suggestionVersions: AiAssistVersionRecord<{
    advisoryOnly: true;
    suggestions: AiAssistSuggestionPayload[];
  }>[];
  selectedVersion: number;
}

export interface CaseAiAssistPanelViewModel {
  caseId: string;
  tenantId: string;
  selectedVersion: number;
  availableVersions: Array<{ version: number; generatedAt: string }>;
  summarySections: {
    whatHappened: string;
    impact: string;
    confidence: "low" | "medium" | "high";
    uncertainty: {
      insufficientEvidence: boolean;
      explanation: string;
    };
    evidenceRefs: AiAssistCitationView[];
  };
  suggestionCards: Array<{
    action: string;
    rationale: string;
    priority: number;
    evidenceRefs: AiAssistCitationView[];
  }>;
  citationDiff: {
    addedRefIds: string[];
    removedRefIds: string[];
  };
  advisoryOnly: true;
  autonomousActionsEnabled: false;
}

export interface CaseAiAssistGenerateRequest {
  tenantId: string;
  caseId: string;
  actorUserId: string;
  regenerate: boolean;
}

export class CaseAiAssistPanelError extends Error {
  constructor(readonly code: "CASE_AI_ASSIST_REQUEST_FAILED", message: string) {
    super(message);
    this.name = "CaseAiAssistPanelError";
  }
}

function mapPanelError(error: CaseApiErrorEnvelope): CaseAiAssistPanelError {
  return new CaseAiAssistPanelError(
    "CASE_AI_ASSIST_REQUEST_FAILED",
    `${error.error.code}: ${error.error.message}`,
  );
}

function cloneCitations(citations: AiAssistCitationView[]): AiAssistCitationView[] {
  return citations.map((citation) => ({
    refId: citation.refId,
    sourceVersion: citation.sourceVersion,
    deepLink: citation.deepLink,
  }));
}

function cloneSummaryVersion(
  entry: AiAssistVersionRecord<AiAssistSummaryPayload>,
): AiAssistVersionRecord<AiAssistSummaryPayload> {
  return {
    ...entry,
    payload: {
      ...entry.payload,
      uncertainty: { ...entry.payload.uncertainty },
      evidenceRefs: cloneCitations(entry.payload.evidenceRefs),
    },
    evidenceRefs: cloneCitations(entry.evidenceRefs),
    evidenceDeltaFromPrevious: {
      addedRefIds: entry.evidenceDeltaFromPrevious.addedRefIds.slice(),
      removedRefIds: entry.evidenceDeltaFromPrevious.removedRefIds.slice(),
    },
  };
}

function cloneSuggestionsVersion(
  entry: AiAssistVersionRecord<{ advisoryOnly: true; suggestions: AiAssistSuggestionPayload[] }>,
): AiAssistVersionRecord<{ advisoryOnly: true; suggestions: AiAssistSuggestionPayload[] }> {
  return {
    ...entry,
    payload: {
      advisoryOnly: true,
      suggestions: entry.payload.suggestions.map((item) => ({
        action: item.action,
        rationale: item.rationale,
        priority: item.priority,
        evidenceRefs: cloneCitations(item.evidenceRefs),
      })),
    },
    evidenceRefs: cloneCitations(entry.evidenceRefs),
    evidenceDeltaFromPrevious: {
      addedRefIds: entry.evidenceDeltaFromPrevious.addedRefIds.slice(),
      removedRefIds: entry.evidenceDeltaFromPrevious.removedRefIds.slice(),
    },
  };
}

export function createCaseAiAssistPanelState(payload: CaseAiAssistResponsePayload): CaseAiAssistPanelState {
  return {
    caseId: payload.caseId,
    tenantId: payload.tenantId,
    summaryVersions: [cloneSummaryVersion(payload.summary)],
    suggestionVersions: [cloneSuggestionsVersion(payload.suggestions)],
    selectedVersion: payload.summary.version,
  };
}

function sortByVersionDescending<TPayload>(
  versions: AiAssistVersionRecord<TPayload>[],
): AiAssistVersionRecord<TPayload>[] {
  return versions.slice().sort((left, right) => right.version - left.version);
}

export function applyCaseAiAssistResponse(
  state: CaseAiAssistPanelState,
  payload: CaseAiAssistResponsePayload,
): CaseAiAssistPanelState {
  if (state.caseId !== payload.caseId || state.tenantId !== payload.tenantId) {
    return createCaseAiAssistPanelState(payload);
  }

  const summaryByVersion = new Map<number, AiAssistVersionRecord<AiAssistSummaryPayload>>();
  for (const version of state.summaryVersions) {
    summaryByVersion.set(version.version, cloneSummaryVersion(version));
  }
  summaryByVersion.set(payload.summary.version, cloneSummaryVersion(payload.summary));

  const suggestionsByVersion = new Map<
    number,
    AiAssistVersionRecord<{ advisoryOnly: true; suggestions: AiAssistSuggestionPayload[] }>
  >();
  for (const version of state.suggestionVersions) {
    suggestionsByVersion.set(version.version, cloneSuggestionsVersion(version));
  }
  suggestionsByVersion.set(payload.suggestions.version, cloneSuggestionsVersion(payload.suggestions));

  return {
    ...state,
    summaryVersions: sortByVersionDescending(Array.from(summaryByVersion.values())),
    suggestionVersions: sortByVersionDescending(Array.from(suggestionsByVersion.values())),
    selectedVersion: payload.summary.version,
  };
}

export function selectCaseAiAssistVersion(
  state: CaseAiAssistPanelState,
  version: number,
): CaseAiAssistPanelState {
  const hasSummary = state.summaryVersions.some((entry) => entry.version === version);
  const hasSuggestions = state.suggestionVersions.some((entry) => entry.version === version);
  if (!hasSummary || !hasSuggestions) {
    return state;
  }
  return {
    ...state,
    selectedVersion: version,
  };
}

function byVersion<TPayload>(
  versions: AiAssistVersionRecord<TPayload>[],
  version: number,
): AiAssistVersionRecord<TPayload> | null {
  return versions.find((entry) => entry.version === version) ?? null;
}

export function buildCaseAiAssistPanelViewModel(state: CaseAiAssistPanelState): CaseAiAssistPanelViewModel {
  const summary = byVersion(state.summaryVersions, state.selectedVersion) ?? state.summaryVersions[0];
  const suggestions = byVersion(state.suggestionVersions, state.selectedVersion) ?? state.suggestionVersions[0];
  const summaryRefs = cloneCitations(summary.payload.evidenceRefs);
  return {
    caseId: state.caseId,
    tenantId: state.tenantId,
    selectedVersion: summary.version,
    availableVersions: state.summaryVersions.map((entry) => ({
      version: entry.version,
      generatedAt: entry.generatedAt,
    })),
    summarySections: {
      whatHappened: summary.payload.whatHappened,
      impact: summary.payload.impact,
      confidence: summary.payload.confidence,
      uncertainty: { ...summary.payload.uncertainty },
      evidenceRefs: summaryRefs,
    },
    suggestionCards: suggestions.payload.suggestions.map((item) => ({
      action: item.action,
      rationale: item.rationale,
      priority: item.priority,
      evidenceRefs: cloneCitations(item.evidenceRefs),
    })),
    citationDiff: {
      addedRefIds: summary.evidenceDeltaFromPrevious.addedRefIds.slice(),
      removedRefIds: summary.evidenceDeltaFromPrevious.removedRefIds.slice(),
    },
    advisoryOnly: true,
    autonomousActionsEnabled: false,
  };
}

export function buildCaseAiAssistGenerateRequest(
  state: Pick<CaseAiAssistPanelState, "tenantId" | "caseId">,
  actorUserId: string,
  regenerate: boolean,
): CaseAiAssistGenerateRequest {
  return {
    tenantId: state.tenantId,
    caseId: state.caseId,
    actorUserId,
    regenerate,
  };
}

export async function generateCaseAiAssistPanel(
  state: CaseAiAssistPanelState,
  actorUserId: string,
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseAiAssistPanelState> {
  const request = buildCaseAiAssistGenerateRequest(state, actorUserId, false);
  const response = await apiClient.generateCaseAiAssist(request);
  if (!response.ok) {
    throw mapPanelError(response);
  }
  return applyCaseAiAssistResponse(state, response.item);
}

export async function regenerateCaseAiAssistPanel(
  state: CaseAiAssistPanelState,
  actorUserId: string,
  apiClient: CaseApiClient = createCaseApiClient(),
): Promise<CaseAiAssistPanelState> {
  const request = buildCaseAiAssistGenerateRequest(state, actorUserId, true);
  const response = await apiClient.generateCaseAiAssist(request);
  if (!response.ok) {
    throw mapPanelError(response);
  }
  return applyCaseAiAssistResponse(state, response.item);
}
