export interface SuppressionLeaseState {
  dedupeKey: string;
  anchorAlertId: string;
  anchorOccurredAt: string;
  windowExpiresAt: string;
  suppressedCount: number;
  reopenCount: number;
  highestSeverity: number;
  criticalContextHash: string;
}

export interface SuppressionDecisionInput {
  dedupeKey: string;
  occurredAt: string;
  suppressionWindowMs: number;
  alertId: string;
  severity: number;
  criticalContextHash: string;
}

export type SuppressionDecision =
  | {
      action: "emit";
      reason: "new-window";
      state: SuppressionLeaseState;
      referencedAlertId: null;
    }
  | {
      action: "emit";
      reason: "escalated";
      state: SuppressionLeaseState;
      referencedAlertId: string;
    }
  | {
      action: "suppress";
      reason: "within-window";
      state: SuppressionLeaseState;
      referencedAlertId: string;
    };

export interface SuppressionStore {
  evaluate(input: SuppressionDecisionInput): SuppressionDecision;
  get(dedupeKey: string): SuppressionLeaseState | null;
}

function parseTimestamp(value: string): number {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`occurredAt must be valid ISO-8601: ${value}`);
  }
  return parsed;
}

export function hasCriticalContextChanged(previousHash: string, nextHash: string): boolean {
  return previousHash !== nextHash;
}

export class InMemorySuppressionStore implements SuppressionStore {
  private readonly entries = new Map<string, SuppressionLeaseState>();

  evaluate(input: SuppressionDecisionInput): SuppressionDecision {
    const occurredAtMs = parseTimestamp(input.occurredAt);
    if (!Number.isFinite(input.suppressionWindowMs) || input.suppressionWindowMs <= 0) {
      throw new Error("suppressionWindowMs must be greater than zero");
    }

    const existing = this.entries.get(input.dedupeKey);
    if (!existing || occurredAtMs >= Date.parse(existing.windowExpiresAt)) {
      const state: SuppressionLeaseState = {
        dedupeKey: input.dedupeKey,
        anchorAlertId: input.alertId,
        anchorOccurredAt: input.occurredAt,
        windowExpiresAt: new Date(occurredAtMs + input.suppressionWindowMs).toISOString(),
        suppressedCount: existing?.suppressedCount ?? 0,
        reopenCount: existing?.reopenCount ?? 0,
        highestSeverity: input.severity,
        criticalContextHash: input.criticalContextHash,
      };
      this.entries.set(input.dedupeKey, state);
      return {
        action: "emit",
        reason: "new-window",
        state: structuredClone(state),
        referencedAlertId: null,
      };
    }

    const severityIncreased = input.severity > existing.highestSeverity;
    const contextChanged = hasCriticalContextChanged(existing.criticalContextHash, input.criticalContextHash);
    if (severityIncreased || contextChanged) {
      const previousAnchor = existing.anchorAlertId;
      const state: SuppressionLeaseState = {
        ...existing,
        anchorAlertId: input.alertId,
        anchorOccurredAt: input.occurredAt,
        highestSeverity: Math.max(existing.highestSeverity, input.severity),
        criticalContextHash: input.criticalContextHash,
        reopenCount: existing.reopenCount + 1,
      };
      this.entries.set(input.dedupeKey, state);
      return {
        action: "emit",
        reason: "escalated",
        state: structuredClone(state),
        referencedAlertId: previousAnchor,
      };
    }

    const state: SuppressionLeaseState = {
      ...existing,
      suppressedCount: existing.suppressedCount + 1,
    };
    this.entries.set(input.dedupeKey, state);
    return {
      action: "suppress",
      reason: "within-window",
      state: structuredClone(state),
      referencedAlertId: existing.anchorAlertId,
    };
  }

  get(dedupeKey: string): SuppressionLeaseState | null {
    const state = this.entries.get(dedupeKey);
    return state ? structuredClone(state) : null;
  }
}

