import { createHash } from "node:crypto";

export interface CorrelationAlertDocument {
  alertId: string;
  dedupeKey: string;
  tenantId: string;
  ruleId: string;
  rulePackId: string;
  ruleVersion: number;
  correlationRunId: string;
  matchEventIds: string[];
  severity: number;
  suppression: {
    suppressedCount: number;
    reopenCount: number;
    referencedAlertId: string | null;
    reason: "new-window" | "escalated";
  };
  explainability: {
    patternType: string;
    contextHash: string;
    evaluatedAt: string;
  };
  createdAt: string;
}

export interface CorrelationAlertWriteResult {
  created: boolean;
  duplicate: boolean;
}

export interface CorrelationAlertWriter {
  createOnly(alert: CorrelationAlertDocument): Promise<CorrelationAlertWriteResult> | CorrelationAlertWriteResult;
}

export interface OpenSearchAlertIndexRequest {
  index: string;
  id: string;
  op_type: "create";
  refresh: false | "wait_for";
  document: Record<string, unknown>;
}

export interface OpenSearchAlertClient {
  index(request: OpenSearchAlertIndexRequest): unknown;
}

export interface OpenSearchCorrelationAlertWriterOptions {
  indexAlias?: string;
  refresh?: false | "wait_for";
}

const DEFAULT_ALERT_INDEX_ALIAS = "correlation-alerts";

function isDuplicateCreateError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return (
    message.includes("version_conflict") ||
    message.includes("already exists") ||
    message.includes("document already exists") ||
    message.includes("409")
  );
}

function toIndexDocument(alert: CorrelationAlertDocument): Record<string, unknown> {
  return {
    alert_id: alert.alertId,
    dedupe_key: alert.dedupeKey,
    tenant_id: alert.tenantId,
    rule_id: alert.ruleId,
    rule_pack_id: alert.rulePackId,
    rule_version: alert.ruleVersion,
    correlation_run_id: alert.correlationRunId,
    match_event_ids: alert.matchEventIds,
    severity: alert.severity,
    suppression: {
      suppressed_count: alert.suppression.suppressedCount,
      reopen_count: alert.suppression.reopenCount,
      referenced_alert_id: alert.suppression.referencedAlertId,
      reason: alert.suppression.reason,
    },
    explainability: {
      pattern_type: alert.explainability.patternType,
      context_hash: alert.explainability.contextHash,
      evaluated_at: alert.explainability.evaluatedAt,
    },
    created_at: alert.createdAt,
  };
}

export class OpenSearchCorrelationAlertWriter implements CorrelationAlertWriter {
  private readonly indexAlias: string;
  private readonly refresh: false | "wait_for";

  constructor(
    private readonly client: OpenSearchAlertClient,
    options: OpenSearchCorrelationAlertWriterOptions = {},
  ) {
    this.indexAlias = options.indexAlias ?? DEFAULT_ALERT_INDEX_ALIAS;
    this.refresh = options.refresh ?? "wait_for";
  }

  createOnly(alert: CorrelationAlertDocument): CorrelationAlertWriteResult {
    try {
      this.client.index({
        index: this.indexAlias,
        id: alert.alertId,
        op_type: "create",
        refresh: this.refresh,
        document: toIndexDocument(alert),
      });
      return {
        created: true,
        duplicate: false,
      };
    } catch (error) {
      if (isDuplicateCreateError(error)) {
        return {
          created: false,
          duplicate: true,
        };
      }
      throw error;
    }
  }
}

export class InMemoryCorrelationAlertWriter implements CorrelationAlertWriter {
  private readonly alerts = new Map<string, CorrelationAlertDocument>();

  createOnly(alert: CorrelationAlertDocument): CorrelationAlertWriteResult {
    if (this.alerts.has(alert.alertId)) {
      return {
        created: false,
        duplicate: true,
      };
    }
    this.alerts.set(alert.alertId, structuredClone(alert));
    return {
      created: true,
      duplicate: false,
    };
  }

  get(alertId: string): CorrelationAlertDocument | null {
    const found = this.alerts.get(alertId);
    return found ? structuredClone(found) : null;
  }
}

export function buildAlertId(identity: {
  dedupeKey: string;
  ruleId: string;
  ruleVersion: number;
  severity: number;
  contextHash: string;
}): string {
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        dedupeKey: identity.dedupeKey,
        ruleId: identity.ruleId,
        ruleVersion: identity.ruleVersion,
        severity: identity.severity,
        contextHash: identity.contextHash,
      }),
    )
    .digest("hex");

  return `alert-${digest.slice(0, 16)}`;
}

