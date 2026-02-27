export interface AlertDetailMetadata {
  rule_pack: string;
  rule_version: number;
  correlation_run_id: string;
  evaluated_at: string;
}

export interface AlertDetailCondition {
  field: string;
  operator: string;
  expected: string | number | boolean;
  actual: string | number | boolean;
}

export interface AlertDetailSequenceStep {
  step: number;
  description: string;
  matched_event_ids: string[];
}

export interface AlertEvidenceCardPayload {
  event_id: string;
  timestamp: string;
  entity: {
    type: string;
    id: string;
    label: string;
  };
  summary: string;
  deep_link: string;
  compact: {
    title: string;
    highlights: string[];
  };
  expanded: {
    event: {
      id: string;
      timestamp: string;
      entity: {
        type: string;
        id: string;
      };
    };
    context: {
      summary: string;
    };
    details: Record<string, unknown>;
  };
}

export interface AlertDetailPayload {
  alert_id: string;
  tenant_id: string;
  rule_id: string;
  severity: number;
  created_at: string;
  metadata: AlertDetailMetadata;
  explain: {
    summary: string;
    matched_conditions: AlertDetailCondition[];
    sequence_steps: AlertDetailSequenceStep[];
  };
  evidence: {
    default_view: "compact";
    items: AlertEvidenceCardPayload[];
  };
}

export interface AlertEvidenceCardViewModel {
  eventId: string;
  summary: string;
  timestamp: string;
  entityLabel: string;
  deepLink: string;
  compactHighlights: string[];
  expandedDetails: Record<string, unknown>;
  expanded: boolean;
}

export interface AlertDetailViewModel {
  alertId: string;
  tenantId: string;
  ruleId: string;
  severity: number;
  metadata: AlertDetailMetadata;
  sequenceSummary: string;
  matchedConditions: AlertDetailCondition[];
  sequenceSteps: AlertDetailSequenceStep[];
  evidenceDefaultView: "compact";
  evidenceCards: AlertEvidenceCardViewModel[];
}

export interface AlertDetailState {
  payload: AlertDetailPayload;
  expandedEvidenceEventIds: Set<string>;
}

function toEvidenceCard(
  source: AlertEvidenceCardPayload,
  expandedEvidenceEventIds: Set<string>,
): AlertEvidenceCardViewModel {
  return {
    eventId: source.event_id,
    summary: source.compact.title,
    timestamp: source.timestamp,
    entityLabel: source.entity.label,
    deepLink: source.deep_link,
    compactHighlights: source.compact.highlights.slice(),
    expandedDetails: structuredClone(source.expanded.details),
    expanded: expandedEvidenceEventIds.has(source.event_id),
  };
}

export function createAlertDetailState(payload: AlertDetailPayload): AlertDetailState {
  return {
    payload: structuredClone(payload),
    expandedEvidenceEventIds: new Set<string>(),
  };
}

export function toggleEvidenceCard(state: AlertDetailState, eventId: string): AlertDetailState {
  const nextExpanded = new Set(state.expandedEvidenceEventIds);
  if (nextExpanded.has(eventId)) {
    nextExpanded.delete(eventId);
  } else {
    nextExpanded.add(eventId);
  }

  return {
    payload: state.payload,
    expandedEvidenceEventIds: nextExpanded,
  };
}

export function getEvidenceDeepLink(state: AlertDetailState, eventId: string): string | null {
  const found = state.payload.evidence.items.find((item) => item.event_id === eventId);
  return found ? found.deep_link : null;
}

export function buildAlertDetailViewModel(state: AlertDetailState): AlertDetailViewModel {
  const { payload } = state;
  return {
    alertId: payload.alert_id,
    tenantId: payload.tenant_id,
    ruleId: payload.rule_id,
    severity: payload.severity,
    metadata: { ...payload.metadata },
    sequenceSummary: payload.explain.summary,
    matchedConditions: payload.explain.matched_conditions.map((condition) => ({ ...condition })),
    sequenceSteps: payload.explain.sequence_steps.map((step) => ({
      step: step.step,
      description: step.description,
      matched_event_ids: step.matched_event_ids.slice(),
    })),
    evidenceDefaultView: payload.evidence.default_view,
    evidenceCards: payload.evidence.items.map((item) =>
      toEvidenceCard(item, state.expandedEvidenceEventIds),
    ),
  };
}
