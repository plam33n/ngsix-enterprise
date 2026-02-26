export const PIVOT_ORDER = ["user", "host", "ip", "process", "rule", "case"] as const;
export type PivotType = (typeof PIVOT_ORDER)[number];

export interface PivotTimeRange {
  from: string;
  to: string;
}

export interface PivotHistoryEntry {
  step: number;
  pivot: PivotType;
  value: string;
  occurredAt: string;
}

export interface PivotHistoryState {
  timeRange: PivotTimeRange;
  entries: PivotHistoryEntry[];
}

export class PivotHistoryError extends Error {
  constructor(
    readonly code: "PIVOT_HISTORY_INVALID" | "PIVOT_ORDER_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "PivotHistoryError";
  }
}

export function createPivotHistoryState(
  timeRange: PivotTimeRange,
  entries: PivotHistoryEntry[] = [],
): PivotHistoryState {
  validatePivotHistory(entries);
  return {
    timeRange: { ...timeRange },
    entries: entries.map((entry) => ({ ...entry })),
  };
}

export function appendPivotHistoryEntry(
  state: PivotHistoryState,
  entry: Omit<PivotHistoryEntry, "step">,
): PivotHistoryState {
  const expectedPivot = PIVOT_ORDER[state.entries.length];
  if (!expectedPivot) {
    throw new PivotHistoryError("PIVOT_ORDER_INVALID", "pivot sequence already completed");
  }

  if (entry.pivot !== expectedPivot) {
    throw new PivotHistoryError(
      "PIVOT_ORDER_INVALID",
      `expected pivot ${expectedPivot}, received ${entry.pivot}`,
    );
  }

  const appended: PivotHistoryEntry = {
    ...entry,
    step: state.entries.length + 1,
  };
  return {
    timeRange: { ...state.timeRange },
    entries: [...state.entries, appended],
  };
}

export function validatePivotHistory(entries: PivotHistoryEntry[]): void {
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const expectedPivot = PIVOT_ORDER[index];
    if (!entry || entry.step !== index + 1 || entry.pivot !== expectedPivot) {
      throw new PivotHistoryError(
        "PIVOT_HISTORY_INVALID",
        "pivot history must be append-only and follow user -> host -> ip -> process -> rule -> case",
      );
    }
  }
}
