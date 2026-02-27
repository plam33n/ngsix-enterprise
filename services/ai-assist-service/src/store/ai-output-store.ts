import { AiCaseSuggestions, AiCaseSummary, AiEvidenceCitation } from "../contracts";

export interface AiOutputEvidenceDelta {
  addedRefIds: string[];
  removedRefIds: string[];
}

interface BaseVersionedAiOutput {
  tenantId: string;
  caseId: string;
  version: number;
  generatedAt: string;
  evidenceRefs: AiEvidenceCitation[];
  evidenceDeltaFromPrevious: AiOutputEvidenceDelta;
}

export interface SummaryVersionRecord extends BaseVersionedAiOutput {
  kind: "summary";
  payload: AiCaseSummary;
}

export interface SuggestionsVersionRecord extends BaseVersionedAiOutput {
  kind: "suggestions";
  payload: AiCaseSuggestions;
}

function cloneEvidenceRefs(evidenceRefs: AiEvidenceCitation[]): AiEvidenceCitation[] {
  return evidenceRefs.map((entry) => ({
    refId: entry.refId,
    sourceVersion: entry.sourceVersion,
    deepLink: entry.deepLink,
  }));
}

function cloneSummary(summary: AiCaseSummary): AiCaseSummary {
  return {
    whatHappened: summary.whatHappened,
    impact: summary.impact,
    confidence: summary.confidence,
    evidenceRefs: cloneEvidenceRefs(summary.evidenceRefs),
    uncertainty: { ...summary.uncertainty },
  };
}

function cloneSuggestions(suggestions: AiCaseSuggestions): AiCaseSuggestions {
  return {
    advisoryOnly: true,
    suggestions: suggestions.suggestions.map((item) => ({
      action: item.action,
      rationale: item.rationale,
      priority: item.priority,
      evidenceRefs: cloneEvidenceRefs(item.evidenceRefs),
    })),
  };
}

function computeEvidenceDelta(
  previous: AiEvidenceCitation[] | null,
  current: AiEvidenceCitation[],
): AiOutputEvidenceDelta {
  const previousIds = new Set((previous ?? []).map((entry) => entry.refId));
  const currentIds = new Set(current.map((entry) => entry.refId));
  const addedRefIds = [...currentIds].filter((refId) => !previousIds.has(refId)).sort();
  const removedRefIds = [...previousIds].filter((refId) => !currentIds.has(refId)).sort();
  return {
    addedRefIds,
    removedRefIds,
  };
}

type VersionBucket = {
  summary: SummaryVersionRecord[];
  suggestions: SuggestionsVersionRecord[];
};

function bucketKey(tenantId: string, caseId: string): string {
  return `${tenantId}::${caseId}`;
}

export class InMemoryAiOutputStore {
  private readonly byCase = new Map<string, VersionBucket>();
  private readonly now: () => string;

  constructor(options?: { now?: () => string }) {
    this.now = options?.now ?? (() => new Date().toISOString());
  }

  private getBucket(tenantId: string, caseId: string): VersionBucket {
    const key = bucketKey(tenantId, caseId);
    const current = this.byCase.get(key);
    if (current) {
      return current;
    }
    const created: VersionBucket = {
      summary: [],
      suggestions: [],
    };
    this.byCase.set(key, created);
    return created;
  }

  appendSummaryVersion(input: {
    tenantId: string;
    caseId: string;
    payload: AiCaseSummary;
    evidenceRefs: AiEvidenceCitation[];
  }): SummaryVersionRecord {
    const bucket = this.getBucket(input.tenantId, input.caseId);
    const previous = bucket.summary[bucket.summary.length - 1];
    const next: SummaryVersionRecord = {
      kind: "summary",
      tenantId: input.tenantId,
      caseId: input.caseId,
      version: bucket.summary.length + 1,
      generatedAt: this.now(),
      payload: cloneSummary(input.payload),
      evidenceRefs: cloneEvidenceRefs(input.evidenceRefs),
      evidenceDeltaFromPrevious: computeEvidenceDelta(previous?.evidenceRefs ?? null, input.evidenceRefs),
    };
    bucket.summary.push(next);
    return cloneSummaryVersion(next);
  }

  appendSuggestionsVersion(input: {
    tenantId: string;
    caseId: string;
    payload: AiCaseSuggestions;
    evidenceRefs: AiEvidenceCitation[];
  }): SuggestionsVersionRecord {
    const bucket = this.getBucket(input.tenantId, input.caseId);
    const previous = bucket.suggestions[bucket.suggestions.length - 1];
    const next: SuggestionsVersionRecord = {
      kind: "suggestions",
      tenantId: input.tenantId,
      caseId: input.caseId,
      version: bucket.suggestions.length + 1,
      generatedAt: this.now(),
      payload: cloneSuggestions(input.payload),
      evidenceRefs: cloneEvidenceRefs(input.evidenceRefs),
      evidenceDeltaFromPrevious: computeEvidenceDelta(previous?.evidenceRefs ?? null, input.evidenceRefs),
    };
    bucket.suggestions.push(next);
    return cloneSuggestionsVersion(next);
  }

  listSummaryVersions(tenantId: string, caseId: string): SummaryVersionRecord[] {
    return this.getBucket(tenantId, caseId).summary.map((entry) => cloneSummaryVersion(entry));
  }

  listSuggestionsVersions(tenantId: string, caseId: string): SuggestionsVersionRecord[] {
    return this.getBucket(tenantId, caseId).suggestions.map((entry) => cloneSuggestionsVersion(entry));
  }
}

function cloneSummaryVersion(entry: SummaryVersionRecord): SummaryVersionRecord {
  return {
    ...entry,
    payload: cloneSummary(entry.payload),
    evidenceRefs: cloneEvidenceRefs(entry.evidenceRefs),
    evidenceDeltaFromPrevious: {
      addedRefIds: entry.evidenceDeltaFromPrevious.addedRefIds.slice(),
      removedRefIds: entry.evidenceDeltaFromPrevious.removedRefIds.slice(),
    },
  };
}

function cloneSuggestionsVersion(entry: SuggestionsVersionRecord): SuggestionsVersionRecord {
  return {
    ...entry,
    payload: cloneSuggestions(entry.payload),
    evidenceRefs: cloneEvidenceRefs(entry.evidenceRefs),
    evidenceDeltaFromPrevious: {
      addedRefIds: entry.evidenceDeltaFromPrevious.addedRefIds.slice(),
      removedRefIds: entry.evidenceDeltaFromPrevious.removedRefIds.slice(),
    },
  };
}
