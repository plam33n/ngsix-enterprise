import { EvaluatedEvent } from "./event-time-engine";

export interface SequencePattern {
  type: "sequence";
  steps: string[];
  windowMs?: number;
}

export interface ThresholdPattern {
  type: "threshold";
  eventType: string;
  count: number;
  windowMs?: number;
}

export type CorrelationPattern = SequencePattern | ThresholdPattern;

export interface CorrelationPatternMatch {
  patternType: CorrelationPattern["type"];
  matchedEventIds: string[];
  startEventTime: string;
  endEventTime: string;
  eventCount: number;
}

function buildMatch(
  patternType: CorrelationPattern["type"],
  matched: EvaluatedEvent[],
): CorrelationPatternMatch {
  return {
    patternType,
    matchedEventIds: matched.map((event) => event.eventId),
    startEventTime: matched[0]?.eventTime ?? "",
    endEventTime: matched[matched.length - 1]?.eventTime ?? "",
    eventCount: matched.length,
  };
}

function evaluateSequence(events: EvaluatedEvent[], pattern: SequencePattern): CorrelationPatternMatch[] {
  if (pattern.steps.length === 0) {
    return [];
  }

  const matches: CorrelationPatternMatch[] = [];
  let cursor = 0;

  while (cursor < events.length) {
    const matched: EvaluatedEvent[] = [];
    let stepIndex = 0;
    let terminalIndex = -1;

    for (let eventIndex = cursor; eventIndex < events.length; eventIndex += 1) {
      const event = events[eventIndex];
      const expectedType = pattern.steps[stepIndex];
      if (event.eventType !== expectedType) {
        continue;
      }

      matched.push(event);
      stepIndex += 1;
      if (stepIndex === pattern.steps.length) {
        terminalIndex = eventIndex;
        break;
      }
    }

    if (terminalIndex < 0) {
      break;
    }

    if (pattern.windowMs !== undefined) {
      const span = matched[matched.length - 1].eventTimeMs - matched[0].eventTimeMs;
      if (span > pattern.windowMs) {
        cursor += 1;
        continue;
      }
    }

    matches.push(buildMatch("sequence", matched));
    cursor = terminalIndex + 1;
  }

  return matches;
}

function evaluateThreshold(events: EvaluatedEvent[], pattern: ThresholdPattern): CorrelationPatternMatch[] {
  if (pattern.count <= 0) {
    throw new Error("threshold count must be greater than zero");
  }

  const candidates = events.filter((event) => event.eventType === pattern.eventType);
  const matches: CorrelationPatternMatch[] = [];
  let cursor = 0;

  while (cursor < candidates.length) {
    const window: EvaluatedEvent[] = [candidates[cursor]];
    let terminal = cursor;

    for (let index = cursor + 1; index < candidates.length; index += 1) {
      const event = candidates[index];
      if (pattern.windowMs !== undefined) {
        const span = event.eventTimeMs - window[0].eventTimeMs;
        if (span > pattern.windowMs) {
          break;
        }
      }

      window.push(event);
      terminal = index;
      if (window.length === pattern.count) {
        break;
      }
    }

    if (window.length < pattern.count) {
      cursor += 1;
      continue;
    }

    const matched = window.slice(0, pattern.count);
    matches.push(buildMatch("threshold", matched));
    cursor = terminal + 1;
  }

  return matches;
}

export function evaluatePattern(
  events: EvaluatedEvent[],
  pattern: CorrelationPattern,
): CorrelationPatternMatch[] {
  if (pattern.type === "sequence") {
    return evaluateSequence(events, pattern);
  }

  return evaluateThreshold(events, pattern);
}
