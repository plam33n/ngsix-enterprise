import { GlobalWatermarkPolicy, LateDropReason, WatermarkDisposition } from "./watermark-policy";
import { CorrelationPattern, CorrelationPatternMatch, evaluatePattern } from "./patterns";

export interface NormalizedCorrelationEvent {
  eventId: string;
  tenantId: string;
  entityKey: string;
  eventType: string;
  eventTime: string;
}

export interface EventTimeEngineConfig {
  globalLatenessMs: number;
}

export interface EvaluatedEvent extends NormalizedCorrelationEvent {
  eventTimeMs: number;
  ingestOrder: number;
  disposition: WatermarkDisposition;
  watermarkMs: number;
}

export interface DroppedLateEvent extends NormalizedCorrelationEvent {
  eventTimeMs: number;
  ingestOrder: number;
  disposition: "dropped_late";
  watermarkMs: number;
  lateDropReason: LateDropReason;
}

export interface EventTimeEvaluationResult {
  orderedAcceptedEvents: EvaluatedEvent[];
  acceptedLateEvents: EvaluatedEvent[];
  droppedLateEvents: DroppedLateEvent[];
  metrics: {
    acceptedLateCount: number;
    droppedLateCount: number;
    watermarkMs: number;
  };
}

export interface EventTimeCorrelationResult extends EventTimeEvaluationResult {
  matches: CorrelationPatternMatch[];
}

function toEventTimeMs(eventTime: string): number {
  const parsed = Date.parse(eventTime);
  if (Number.isNaN(parsed)) {
    throw new Error(`eventTime must be a valid ISO-8601 timestamp: ${eventTime}`);
  }
  return parsed;
}

export function evaluateEventTimeOrder(
  events: NormalizedCorrelationEvent[],
  config: EventTimeEngineConfig,
): EventTimeEvaluationResult {
  const watermarkPolicy = new GlobalWatermarkPolicy({
    globalLatenessMs: config.globalLatenessMs,
  });

  const accepted: EvaluatedEvent[] = [];
  const acceptedLate: EvaluatedEvent[] = [];
  const droppedLate: DroppedLateEvent[] = [];
  let watermarkMs = 0;

  for (const [ingestOrder, event] of events.entries()) {
    const eventTimeMs = toEventTimeMs(event.eventTime);
    const watermarkEvaluation = watermarkPolicy.evaluate(eventTimeMs);
    watermarkMs = watermarkEvaluation.watermarkMs;

    if (watermarkEvaluation.disposition === "dropped_late") {
      droppedLate.push({
        ...event,
        eventTimeMs,
        ingestOrder,
        disposition: "dropped_late",
        watermarkMs,
        lateDropReason: watermarkEvaluation.lateDropReason ?? "beyond_global_watermark",
      });
      continue;
    }

    const evaluated: EvaluatedEvent = {
      ...event,
      eventTimeMs,
      ingestOrder,
      disposition: watermarkEvaluation.disposition,
      watermarkMs,
    };
    accepted.push(evaluated);
    if (watermarkEvaluation.disposition === "accepted_late") {
      acceptedLate.push(evaluated);
    }
  }

  accepted.sort((left, right) => {
    if (left.eventTimeMs !== right.eventTimeMs) {
      return left.eventTimeMs - right.eventTimeMs;
    }
    return left.ingestOrder - right.ingestOrder;
  });

  return {
    orderedAcceptedEvents: accepted,
    acceptedLateEvents: acceptedLate,
    droppedLateEvents: droppedLate,
    metrics: {
      acceptedLateCount: acceptedLate.length,
      droppedLateCount: droppedLate.length,
      watermarkMs,
    },
  };
}

export function evaluateEventTimeCorrelation(
  events: NormalizedCorrelationEvent[],
  config: EventTimeEngineConfig,
  pattern: CorrelationPattern,
): EventTimeCorrelationResult {
  const evaluated = evaluateEventTimeOrder(events, config);
  const matches = evaluatePattern(evaluated.orderedAcceptedEvents, pattern);

  return {
    ...evaluated,
    matches,
  };
}
