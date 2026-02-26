import { IngestErrorCategory } from "../../../packages/ingest-contracts/src/ingest-error-codes";
import { IngestSourceType } from "../../../packages/ingest-contracts/src/source-types";

export interface SourceQualityThresholds {
  minimumSuccessRate: number;
  rollingWindowMinutes: number;
  minimumEvents: number;
}

export const SOURCE_QUALITY_THRESHOLDS: SourceQualityThresholds = {
  minimumSuccessRate: 0.95,
  rollingWindowMinutes: 10,
  minimumEvents: 200,
};

export interface SourceNormalizationOutcome {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  success: boolean;
  timestamp?: string;
  failureCategory?: IngestErrorCategory;
}

interface RecordedSourceOutcome {
  timestampMs: number;
  success: boolean;
  failureCategory?: IngestErrorCategory;
}

interface SourceWindowState {
  outcomes: RecordedSourceOutcome[];
  autoPause: boolean;
  latestAlert?: SourceQualityAlert;
}

export interface SourceQualitySnapshot {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  totalEvents: number;
  successfulEvents: number;
  failedEvents: number;
  normalizationSuccessRate: number;
  autoPause: boolean;
  failureMix: Partial<Record<IngestErrorCategory, number>>;
}

export interface SourceQualityAlert {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  thresholdBreached: number;
  observedSuccessRate: number;
  totalEvents: number;
  failedEvents: number;
  windowMinutes: number;
  failureMix: Partial<Record<IngestErrorCategory, number>>;
  autoPause: true;
  triggeredAt: string;
}

export interface SourceQualityEvaluation {
  snapshot: SourceQualitySnapshot;
  alert?: SourceQualityAlert;
}

export interface SourceKey {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
}

function toSourceKey(source: SourceKey): string {
  return `${source.tenantId}::${source.sourceType}::${source.sourceId}`;
}

function toTimestampMs(timestamp: string | undefined, fallbackMs: number): number {
  if (!timestamp) {
    return fallbackMs;
  }
  const parsed = Date.parse(timestamp);
  return Number.isNaN(parsed) ? fallbackMs : parsed;
}

export class SourceQualityMonitor {
  private readonly windows = new Map<string, SourceWindowState>();

  constructor(
    private readonly thresholds: SourceQualityThresholds = SOURCE_QUALITY_THRESHOLDS,
    private readonly now: () => Date = () => new Date(),
  ) {}

  recordOutcome(outcome: SourceNormalizationOutcome): SourceQualityEvaluation {
    const key = toSourceKey(outcome);
    const state = this.windows.get(key) ?? { outcomes: [], autoPause: false };
    const nowDate = this.now();
    const nowMs = nowDate.getTime();
    const recordedAtMs = toTimestampMs(outcome.timestamp, nowMs);
    const rollingWindowMs = this.thresholds.rollingWindowMinutes * 60 * 1000;
    const minimumTimestamp = nowMs - rollingWindowMs;

    state.outcomes.push({
      timestampMs: recordedAtMs,
      success: outcome.success,
      failureCategory: outcome.success ? undefined : outcome.failureCategory,
    });
    state.outcomes = state.outcomes.filter((entry) => entry.timestampMs >= minimumTimestamp);

    const snapshot = this.buildSnapshot(outcome, state);
    let alert: SourceQualityAlert | undefined;

    const thresholdBreached = snapshot.totalEvents >= this.thresholds.minimumEvents
      && snapshot.normalizationSuccessRate < this.thresholds.minimumSuccessRate;

    if (thresholdBreached && !state.autoPause) {
      state.autoPause = true;
      alert = {
        tenantId: outcome.tenantId,
        sourceType: outcome.sourceType,
        sourceId: outcome.sourceId,
        thresholdBreached: this.thresholds.minimumSuccessRate,
        observedSuccessRate: snapshot.normalizationSuccessRate,
        totalEvents: snapshot.totalEvents,
        failedEvents: snapshot.failedEvents,
        windowMinutes: this.thresholds.rollingWindowMinutes,
        failureMix: snapshot.failureMix,
        autoPause: true,
        triggeredAt: nowDate.toISOString(),
      };
      state.latestAlert = alert;
    }

    this.windows.set(key, state);
    return {
      snapshot: { ...snapshot, autoPause: state.autoPause },
      alert,
    };
  }

  getSourceSnapshot(source: SourceKey): SourceQualitySnapshot | null {
    const key = toSourceKey(source);
    const state = this.windows.get(key);
    if (!state) {
      return null;
    }
    return this.buildSnapshot(source, state);
  }

  getLatestAlert(source: SourceKey): SourceQualityAlert | null {
    const key = toSourceKey(source);
    const state = this.windows.get(key);
    if (!state?.latestAlert) {
      return null;
    }
    return {
      ...state.latestAlert,
      failureMix: { ...state.latestAlert.failureMix },
    };
  }

  private buildSnapshot(source: SourceKey, state: SourceWindowState): SourceQualitySnapshot {
    const totalEvents = state.outcomes.length;
    const successfulEvents = state.outcomes.reduce((count, outcome) => count + (outcome.success ? 1 : 0), 0);
    const failedEvents = totalEvents - successfulEvents;

    const failureMix = state.outcomes.reduce((mix, outcome) => {
      if (!outcome.success && outcome.failureCategory) {
        mix[outcome.failureCategory] = (mix[outcome.failureCategory] ?? 0) + 1;
      }
      return mix;
    }, {} as Partial<Record<IngestErrorCategory, number>>);

    return {
      tenantId: source.tenantId,
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      totalEvents,
      successfulEvents,
      failedEvents,
      normalizationSuccessRate: totalEvents === 0 ? 1 : successfulEvents / totalEvents,
      autoPause: state.autoPause,
      failureMix,
    };
  }
}
