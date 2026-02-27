import { createHash } from "node:crypto";

import { evaluateEventTimeCorrelation, NormalizedCorrelationEvent } from "./event-time-engine";
import { CorrelationPattern, CorrelationPatternMatch } from "./patterns";

interface ActivePointerLike {
  version: number | null;
}

interface RuleVersionLike {
  metadata: {
    version: number;
  };
  definition: Record<string, unknown>;
}

export interface ActiveRuleVersionStore {
  getRuleActivePointer(tenantId: string, ruleId: string): ActivePointerLike;
  listRuleVersions(tenantId: string, ruleId: string): RuleVersionLike[];
}

export interface CorrelationRunRecord {
  runId: string;
  tenantId: string;
  ruleId: string;
  rulePackId: string;
  ruleVersion: number;
  evaluatedAt: string;
  watermarkMs: number;
  acceptedLateCount: number;
  droppedLateCount: number;
  droppedLateEvents: Array<{
    eventId: string;
    lateDropReason: string;
  }>;
  matchCount: number;
}

export interface CorrelationRunMetadataStore {
  write(record: CorrelationRunRecord): Promise<void> | void;
}

export interface CorrelationExecutionResult {
  metadata: CorrelationRunRecord;
  matches: CorrelationPatternMatch[];
}

export interface CorrelationRunnerOptions {
  tenantId: string;
  ruleId: string;
  rulePackId: string;
  events: NormalizedCorrelationEvent[];
  globalLatenessMs: number;
}

export interface CorrelationRunnerDependencies {
  ruleVersionStore: ActiveRuleVersionStore;
  metadataStore: CorrelationRunMetadataStore;
  now?: () => string;
}

function extractCorrelationPattern(definition: Record<string, unknown>): CorrelationPattern {
  const candidate = (definition.correlationPattern ?? definition.pattern) as CorrelationPattern | undefined;
  if (!candidate || (candidate.type !== "sequence" && candidate.type !== "threshold")) {
    throw new Error("Active rule definition does not provide a supported correlation pattern");
  }
  return candidate;
}

function buildRunId(input: {
  tenantId: string;
  ruleId: string;
  rulePackId: string;
  ruleVersion: number;
  evaluatedAt: string;
  acceptedEventIds: string[];
  droppedEventIds: string[];
  matchCount: number;
}): string {
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        tenantId: input.tenantId,
        ruleId: input.ruleId,
        rulePackId: input.rulePackId,
        ruleVersion: input.ruleVersion,
        evaluatedAt: input.evaluatedAt,
        acceptedEventIds: input.acceptedEventIds,
        droppedEventIds: input.droppedEventIds,
        matchCount: input.matchCount,
      }),
    )
    .digest("hex");
  return `run-${digest.slice(0, 16)}`;
}

export function createCorrelationRunner(dependencies: CorrelationRunnerDependencies) {
  const now = dependencies.now ?? (() => new Date().toISOString());

  return {
    async execute(options: CorrelationRunnerOptions): Promise<CorrelationExecutionResult> {
      const activePointer = dependencies.ruleVersionStore.getRuleActivePointer(options.tenantId, options.ruleId);
      if (activePointer.version === null) {
        throw new Error("No active rule version available for correlation execution");
      }

      const versions = dependencies.ruleVersionStore.listRuleVersions(options.tenantId, options.ruleId);
      const active = versions.find((version) => version.metadata.version === activePointer.version);
      if (!active) {
        throw new Error("Active rule version pointer does not match a stored rule version");
      }

      const pattern = extractCorrelationPattern(active.definition);
      const evaluatedAt = now();
      const correlation = evaluateEventTimeCorrelation(
        options.events,
        { globalLatenessMs: options.globalLatenessMs },
        pattern,
      );

      const runId = buildRunId({
        tenantId: options.tenantId,
        ruleId: options.ruleId,
        rulePackId: options.rulePackId,
        ruleVersion: active.metadata.version,
        evaluatedAt,
        acceptedEventIds: correlation.orderedAcceptedEvents.map((event) => event.eventId),
        droppedEventIds: correlation.droppedLateEvents.map((event) => event.eventId),
        matchCount: correlation.matches.length,
      });

      const metadata: CorrelationRunRecord = {
        runId,
        tenantId: options.tenantId,
        ruleId: options.ruleId,
        rulePackId: options.rulePackId,
        ruleVersion: active.metadata.version,
        evaluatedAt,
        watermarkMs: correlation.metrics.watermarkMs,
        acceptedLateCount: correlation.metrics.acceptedLateCount,
        droppedLateCount: correlation.metrics.droppedLateCount,
        droppedLateEvents: correlation.droppedLateEvents.map((event) => ({
          eventId: event.eventId,
          lateDropReason: event.lateDropReason,
        })),
        matchCount: correlation.matches.length,
      };

      await dependencies.metadataStore.write(metadata);

      return {
        metadata,
        matches: correlation.matches,
      };
    },
  };
}
