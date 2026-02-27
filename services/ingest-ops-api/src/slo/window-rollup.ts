export type IngestSloWindow = "1m" | "5m" | "1h";

export interface IngestSloKey {
  tenantId: string;
  sourceType: string;
  sourceId: string;
}

export interface IngestSloCounters {
  events_in: number;
  parsed_ok: number;
  normalized_ok: number;
  dlq: number;
  replayed: number;
  dropped: number;
}

export type IngestSloWindowCounters = Record<IngestSloWindow, IngestSloCounters>;

export type IngestSloStatus = "healthy" | "warning" | "critical" | "insufficient_data";

export interface IngestSloThresholdMetadata {
  metric: "lossPct";
  comparator: "<=";
  target: number;
  appliesToWindow: "5m";
  warningBudgetConsumption: number;
}

export interface IngestSloWindowRecord extends IngestSloKey {
  window: IngestSloWindow;
  counters: IngestSloCounters;
  lossPct: number | null;
  status: IngestSloStatus;
  threshold: IngestSloThresholdMetadata;
}

const WINDOWS: IngestSloWindow[] = ["1m", "5m", "1h"];
const LOSS_THRESHOLD = 0.001;
const WARNING_BUDGET_CONSUMPTION = 0.7;

function toLossPct(counters: IngestSloCounters): number | null {
  if (counters.events_in <= 0) {
    return null;
  }

  return counters.dropped / counters.events_in;
}

function toStatus(window: IngestSloWindow, lossPct: number | null): IngestSloStatus {
  if (lossPct === null) {
    return "insufficient_data";
  }

  if (window !== "5m") {
    return "healthy";
  }

  const budgetConsumption = lossPct / LOSS_THRESHOLD;
  if (budgetConsumption >= 1) {
    return "critical";
  }
  if (budgetConsumption >= WARNING_BUDGET_CONSUMPTION) {
    return "warning";
  }
  return "healthy";
}

export function rollupIngestSloWindows(
  key: IngestSloKey,
  countersByWindow: IngestSloWindowCounters,
): Record<IngestSloWindow, IngestSloWindowRecord> {
  return WINDOWS.reduce(
    (acc, window) => {
      const counters = countersByWindow[window];
      const lossPct = toLossPct(counters);
      acc[window] = {
        tenantId: key.tenantId,
        sourceType: key.sourceType,
        sourceId: key.sourceId,
        window,
        counters,
        lossPct,
        status: toStatus(window, lossPct),
        threshold: {
          metric: "lossPct",
          comparator: "<=",
          target: LOSS_THRESHOLD,
          appliesToWindow: "5m",
          warningBudgetConsumption: WARNING_BUDGET_CONSUMPTION,
        },
      };
      return acc;
    },
    {} as Record<IngestSloWindow, IngestSloWindowRecord>,
  );
}
