import { SearchTimeRangeInput, compileSearchQuery } from "./query-compiler";
import { OpenSearchQueryBody } from "./query-scope";

export const PIVOT_ORDER = ["user", "host", "ip", "process", "rule", "case"] as const;
export type PivotType = (typeof PIVOT_ORDER)[number];

export interface PivotHistoryEntry {
  step: number;
  pivot: PivotType;
  value: string;
  occurredAt: string;
}

export type PivotCaseContext =
  | {
      type: "linked-case";
      caseId: string;
      panel: "case-details";
    }
  | {
      type: "create-case";
      ctaLabel: "Create case";
      prefill: {
        entityType: Exclude<PivotType, "case">;
        entityValue: string;
      };
    }
  | {
      type: "none";
    };

export interface PivotResolveInput {
  pivot: PivotType;
  value: string;
  timeRange: SearchTimeRangeInput;
  history: PivotHistoryEntry[];
  linkedCaseId?: string | null;
  now?: Date;
}

export interface PivotResolveResult {
  compiledBody: OpenSearchQueryBody;
  history: PivotHistoryEntry[];
  timeRange: SearchTimeRangeInput;
  nextPivot: PivotType | null;
  caseContext: PivotCaseContext;
}

const PIVOT_FIELD_BY_TYPE: Record<Exclude<PivotType, "case">, string> = {
  user: "user.id",
  host: "host.name",
  ip: "source.ip",
  process: "process.name",
  rule: "rule.id",
};

export class PivotResolverError extends Error {
  constructor(
    readonly code: "PIVOT_ORDER_INVALID" | "PIVOT_VALUE_INVALID" | "PIVOT_HISTORY_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "PivotResolverError";
  }
}

function normalizeRequiredValue(value: string, fieldName: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new PivotResolverError("PIVOT_VALUE_INVALID", `${fieldName} must be provided`);
  }
  return normalized;
}

function expectedPivotForHistory(history: PivotHistoryEntry[]): PivotType {
  const expected = PIVOT_ORDER[history.length];
  if (!expected) {
    throw new PivotResolverError(
      "PIVOT_HISTORY_INVALID",
      "pivot history already reached terminal case step",
    );
  }
  return expected;
}

function validateHistoryOrder(history: PivotHistoryEntry[]): void {
  for (let index = 0; index < history.length; index += 1) {
    const entry = history[index];
    const expectedPivot = PIVOT_ORDER[index];
    if (!entry || entry.step !== index + 1 || entry.pivot !== expectedPivot) {
      throw new PivotResolverError(
        "PIVOT_HISTORY_INVALID",
        "pivot history must be append-only and ordered user -> host -> ip -> process -> rule -> case",
      );
    }
  }
}

function resolveCaseContext(
  pivot: PivotType,
  input: Pick<PivotResolveInput, "linkedCaseId" | "history" | "value">,
): PivotCaseContext {
  if (pivot !== "case") {
    return { type: "none" };
  }

  if (typeof input.linkedCaseId === "string" && input.linkedCaseId.trim()) {
    return {
      type: "linked-case",
      caseId: input.linkedCaseId.trim(),
      panel: "case-details",
    };
  }

  const lastEntityPivot = input.history[input.history.length - 1];
  const entityType = (lastEntityPivot?.pivot ?? "rule") as Exclude<PivotType, "case">;
  const entityValue = lastEntityPivot?.value ?? input.value;
  return {
    type: "create-case",
    ctaLabel: "Create case",
    prefill: {
      entityType,
      entityValue,
    },
  };
}

export function resolvePivotToSearch(input: PivotResolveInput): PivotResolveResult {
  validateHistoryOrder(input.history);

  const expectedPivot = expectedPivotForHistory(input.history);
  if (input.pivot !== expectedPivot) {
    throw new PivotResolverError(
      "PIVOT_ORDER_INVALID",
      `expected pivot ${expectedPivot} at step ${input.history.length + 1}, received ${input.pivot}`,
    );
  }

  const pivotValue = normalizeRequiredValue(input.value, "pivot value");
  const caseContext = resolveCaseContext(input.pivot, {
    linkedCaseId: input.linkedCaseId,
    history: input.history,
    value: pivotValue,
  });

  const quickFilters: Array<{ field: string; value: string }> = [];
  if (input.pivot === "case") {
    if (caseContext.type === "linked-case") {
      quickFilters.push({ field: "case.id", value: caseContext.caseId });
    }
  } else {
    quickFilters.push({ field: PIVOT_FIELD_BY_TYPE[input.pivot], value: pivotValue });
  }

  const compiledBody = compileSearchQuery({
    quickFilters,
    timeRange: input.timeRange,
  });

  const nowIso = (input.now ?? new Date()).toISOString();
  const nextHistoryEntry: PivotHistoryEntry = {
    step: input.history.length + 1,
    pivot: input.pivot,
    value: pivotValue,
    occurredAt: nowIso,
  };
  const history = [...input.history, nextHistoryEntry];

  return {
    compiledBody,
    history,
    timeRange: input.timeRange,
    nextPivot: PIVOT_ORDER[history.length] ?? null,
    caseContext,
  };
}
