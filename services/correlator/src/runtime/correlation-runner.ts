import { createHash } from "node:crypto";

import { buildAlertId, CorrelationAlertDocument, CorrelationAlertWriter } from "../output/alert-writer";
import { buildDedupeKey, DEFAULT_DEDUPE_BUCKET_MS } from "../state/dedupe-key";
import { DedupeStore } from "../state/dedupe-store";
import { SuppressionStore } from "../state/suppression-store";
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
  alertDecisions: CorrelationAlertDecision[];
}

export interface CorrelationRunnerOptions {
  tenantId: string;
  ruleId: string;
  rulePackId: string;
  events: NormalizedCorrelationEvent[];
  globalLatenessMs: number;
  suppressionWindowMs?: number;
  dedupeBucketMs?: number;
}

export interface CorrelationRunnerDependencies {
  ruleVersionStore: ActiveRuleVersionStore;
  metadataStore: CorrelationRunMetadataStore;
  dedupeStore?: DedupeStore;
  suppressionStore?: SuppressionStore;
  alertWriter?: CorrelationAlertWriter;
  now?: () => string;
}

export interface CorrelationAlertDecision {
  dedupeKey: string;
  alertId: string;
  action: "emitted" | "suppressed" | "duplicate-write";
  reason: "new-window" | "escalated" | "within-window" | "duplicate-alert-id";
  referencedAlertId: string | null;
  suppressionCount: number;
  reopenCount: number;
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

function extractSeverity(definition: Record<string, unknown>): number {
  const candidate = definition.severity;
  if (typeof candidate === "number" && Number.isFinite(candidate)) {
    return Math.max(1, Math.floor(candidate));
  }
  if (typeof candidate === "string") {
    const normalized = candidate.trim().toLowerCase();
    if (normalized === "critical") {
      return 4;
    }
    if (normalized === "high") {
      return 3;
    }
    if (normalized === "medium") {
      return 2;
    }
    if (normalized === "low") {
      return 1;
    }
  }
  return 1;
}

function buildCriticalContextHash(
  pattern: CorrelationPattern,
  match: CorrelationPatternMatch,
  definition: Record<string, unknown>,
): string {
  const marker = definition.criticalContext ?? definition.escalationContext ?? "";
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        patternType: pattern.type,
        matchedEventIds: match.matchedEventIds,
        marker,
      }),
    )
    .digest("hex");
  return digest.slice(0, 16);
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

      const alertDecisions: CorrelationAlertDecision[] = [];
      if (dependencies.suppressionStore && dependencies.alertWriter) {
        const suppressionWindowMs = options.suppressionWindowMs ?? 15 * 60 * 1000;
        const dedupeBucketMs = options.dedupeBucketMs ?? DEFAULT_DEDUPE_BUCKET_MS;
        const severity = extractSeverity(active.definition);

        for (const match of correlation.matches) {
          const occurredAt = match.endEventTime || evaluatedAt;
          const entityKey = options.events.find((event) => match.matchedEventIds.includes(event.eventId))?.entityKey;
          if (!entityKey) {
            continue;
          }

          const dedupeKey = buildDedupeKey({
            ruleId: options.ruleId,
            tenantId: options.tenantId,
            entityKey,
            eventTime: occurredAt,
            bucketMs: dedupeBucketMs,
          });
          const contextHash = buildCriticalContextHash(pattern, match, active.definition);
          const alertId = buildAlertId({
            dedupeKey,
            ruleId: options.ruleId,
            ruleVersion: active.metadata.version,
            severity,
            contextHash,
          });

          const suppression = dependencies.suppressionStore.evaluate({
            dedupeKey,
            occurredAt,
            suppressionWindowMs,
            alertId,
            severity,
            criticalContextHash: contextHash,
          });

          if (suppression.action === "suppress") {
            alertDecisions.push({
              dedupeKey,
              alertId,
              action: "suppressed",
              reason: "within-window",
              referencedAlertId: suppression.referencedAlertId,
              suppressionCount: suppression.state.suppressedCount,
              reopenCount: suppression.state.reopenCount,
            });
            continue;
          }

          const alertDocument: CorrelationAlertDocument = {
            alertId,
            dedupeKey,
            tenantId: options.tenantId,
            ruleId: options.ruleId,
            rulePackId: options.rulePackId,
            ruleVersion: active.metadata.version,
            correlationRunId: runId,
            matchEventIds: match.matchedEventIds,
            severity,
            suppression: {
              suppressedCount: suppression.state.suppressedCount,
              reopenCount: suppression.state.reopenCount,
              referencedAlertId: suppression.referencedAlertId,
              reason: suppression.reason,
            },
            explainability: {
              patternType: match.patternType,
              contextHash,
              evaluatedAt,
            },
            createdAt: evaluatedAt,
          };

          const writeResult = await dependencies.alertWriter.createOnly(alertDocument);
          if (!writeResult.created) {
            alertDecisions.push({
              dedupeKey,
              alertId,
              action: "duplicate-write",
              reason: "duplicate-alert-id",
              referencedAlertId: suppression.referencedAlertId,
              suppressionCount: suppression.state.suppressedCount,
              reopenCount: suppression.state.reopenCount,
            });
            continue;
          }

          if (dependencies.dedupeStore) {
            dependencies.dedupeStore.register({
              dedupeKey,
              alertId,
              occurredAt: evaluatedAt,
            });
          }

          alertDecisions.push({
            dedupeKey,
            alertId,
            action: "emitted",
            reason: suppression.reason,
            referencedAlertId: suppression.referencedAlertId,
            suppressionCount: suppression.state.suppressedCount,
            reopenCount: suppression.state.reopenCount,
          });
        }
      }

      return {
        metadata,
        matches: correlation.matches,
        alertDecisions,
      };
    },
  };
}
