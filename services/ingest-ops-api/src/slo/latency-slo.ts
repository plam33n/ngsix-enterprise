export type LatencySloWindow = "1m" | "5m" | "1h";
export type LatencySloStatus = "healthy" | "warning" | "critical" | "insufficient_data";

export interface LatencySloKey {
  tenantId: string;
  sourceType: string;
  sourceId: string;
}

export interface LatencyWindowInput {
  sampleCount: number;
  p95Seconds: number;
  p99Seconds: number;
}

export type LatencyWindowsInput = Record<LatencySloWindow, LatencyWindowInput>;

export interface LatencyThresholds {
  p95MaxSeconds: number;
  p99MaxSeconds: number;
  warningConsumption: number;
  minimumSamples: number;
}

export interface LatencySloWindowRecord extends LatencySloKey {
  window: LatencySloWindow;
  sampleCount: number;
  p95Seconds: number | null;
  p99Seconds: number | null;
  status: LatencySloStatus;
  reason: string;
  threshold: LatencyThresholds;
}

const WINDOWS: LatencySloWindow[] = ["1m", "5m", "1h"];
const DEFAULT_THRESHOLDS: LatencyThresholds = {
  p95MaxSeconds: 120,
  p99MaxSeconds: 300,
  warningConsumption: 0.7,
  minimumSamples: 100,
};

function getStatus(input: LatencyWindowInput, thresholds: LatencyThresholds): {
  status: LatencySloStatus;
  reason: string;
} {
  if (input.sampleCount < thresholds.minimumSamples) {
    return {
      status: "insufficient_data",
      reason: `sample_count_below_minimum:${input.sampleCount}/${thresholds.minimumSamples}`,
    };
  }

  const p95Ratio = input.p95Seconds / thresholds.p95MaxSeconds;
  const p99Ratio = input.p99Seconds / thresholds.p99MaxSeconds;
  if (p95Ratio >= 1 || p99Ratio >= 1) {
    return {
      status: "critical",
      reason: `threshold_breached:p95=${input.p95Seconds}s,p99=${input.p99Seconds}s`,
    };
  }
  if (p95Ratio >= thresholds.warningConsumption || p99Ratio >= thresholds.warningConsumption) {
    return {
      status: "warning",
      reason: `warning_consumption:p95=${p95Ratio.toFixed(3)},p99=${p99Ratio.toFixed(3)}`,
    };
  }

  return {
    status: "healthy",
    reason: "within_threshold",
  };
}

export function evaluateLatencySloWindows(
  key: LatencySloKey,
  windows: LatencyWindowsInput,
  overrides: Partial<LatencyThresholds> = {},
): Record<LatencySloWindow, LatencySloWindowRecord> {
  const thresholds = {
    ...DEFAULT_THRESHOLDS,
    ...overrides,
  };

  return WINDOWS.reduce(
    (acc, window) => {
      const input = windows[window];
      const outcome = getStatus(input, thresholds);
      acc[window] = {
        tenantId: key.tenantId,
        sourceType: key.sourceType,
        sourceId: key.sourceId,
        window,
        sampleCount: input.sampleCount,
        p95Seconds: outcome.status === "insufficient_data" ? null : input.p95Seconds,
        p99Seconds: outcome.status === "insufficient_data" ? null : input.p99Seconds,
        status: outcome.status,
        reason: outcome.reason,
        threshold: thresholds,
      };
      return acc;
    },
    {} as Record<LatencySloWindow, LatencySloWindowRecord>,
  );
}
