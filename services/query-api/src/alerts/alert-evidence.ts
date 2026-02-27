export interface AlertMetadata {
  rule_pack: string;
  rule_version: number;
  correlation_run_id: string;
  evaluated_at: string;
}

export interface MatchedCondition {
  field: string;
  operator: string;
  expected: string | number | boolean;
  actual: string | number | boolean;
}

export interface SequenceStepMatch {
  step: number;
  description: string;
  matched_event_ids: string[];
}

export interface AlertExplainability {
  summary: string;
  matched_conditions: MatchedCondition[];
  sequence_steps: SequenceStepMatch[];
}

export interface AlertEvidenceSourceEvent {
  event_id: string;
  timestamp: string;
  entity: {
    type: string;
    id: string;
    label?: string;
  };
  summary: string;
  details: Record<string, unknown>;
}

export interface AlertEvidenceItem {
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

export interface AlertEvidencePayload {
  default_view: "compact";
  items: AlertEvidenceItem[];
}

export interface EvidenceDeepLinkInput {
  tenantId: string;
  eventIds: string[];
  timeRange?: {
    from: string;
    to: string;
  };
  basePath?: string;
}

export interface BuildAlertDetailInput {
  metadata: AlertMetadata;
  matchedConditions: MatchedCondition[];
  sequenceSteps: SequenceStepMatch[];
  evidenceEvents: AlertEvidenceSourceEvent[];
  tenantId: string;
  timeRange?: {
    from: string;
    to: string;
  };
}

function formatStepSummary(steps: SequenceStepMatch[]): string {
  if (steps.length === 0) {
    return "No sequence steps were matched.";
  }

  const labels = steps
    .slice()
    .sort((left, right) => left.step - right.step)
    .map((step) => `Step ${step.step}: ${step.description}`);
  return labels.join(" -> ");
}

export function buildEvidenceDeepLink(input: EvidenceDeepLinkInput): string {
  const params = new URLSearchParams();
  params.set("tenantId", input.tenantId);

  const eventIds = input.eventIds.slice().sort();
  params.set("eventIds", eventIds.join(","));

  if (input.timeRange) {
    params.set("from", input.timeRange.from);
    params.set("to", input.timeRange.to);
  }

  const basePath = input.basePath ?? "/search";
  return `${basePath}?${params.toString()}`;
}

export function mapAlertEvidence(
  tenantId: string,
  events: AlertEvidenceSourceEvent[],
  timeRange?: {
    from: string;
    to: string;
  },
): AlertEvidencePayload {
  return {
    default_view: "compact",
    items: events.map((event) => {
      const label = event.entity.label ?? `${event.entity.type}:${event.entity.id}`;
      const deepLink = buildEvidenceDeepLink({
        tenantId,
        eventIds: [event.event_id],
        timeRange,
      });

      return {
        event_id: event.event_id,
        timestamp: event.timestamp,
        entity: {
          type: event.entity.type,
          id: event.entity.id,
          label,
        },
        summary: event.summary,
        deep_link: deepLink,
        compact: {
          title: event.summary,
          highlights: [`entity:${label}`, `time:${event.timestamp}`],
        },
        expanded: {
          event: {
            id: event.event_id,
            timestamp: event.timestamp,
            entity: {
              type: event.entity.type,
              id: event.entity.id,
            },
          },
          context: {
            summary: event.summary,
          },
          details: structuredClone(event.details),
        },
      };
    }),
  };
}

export function buildAlertDetailContract(input: BuildAlertDetailInput): {
  metadata: AlertMetadata;
  explain: AlertExplainability;
  evidence: AlertEvidencePayload;
} {
  return {
    metadata: {
      ...input.metadata,
    },
    explain: {
      summary: formatStepSummary(input.sequenceSteps),
      matched_conditions: input.matchedConditions.map((condition) => ({ ...condition })),
      sequence_steps: input.sequenceSteps
        .slice()
        .sort((left, right) => left.step - right.step)
        .map((step) => ({
          step: step.step,
          description: step.description,
          matched_event_ids: step.matched_event_ids.slice(),
        })),
    },
    evidence: mapAlertEvidence(input.tenantId, input.evidenceEvents, input.timeRange),
  };
}
