import {
  PIVOT_ORDER,
  PivotHistoryEntry,
  PivotHistoryError,
  PivotHistoryState,
  PivotTimeRange,
  PivotType,
  createPivotHistoryState,
  validatePivotHistory,
} from "./pivot-history";

export interface PivotMembership {
  tenant_id: string;
  role: string;
  state: string;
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

export interface PivotRouteRequest {
  memberships: PivotMembership[];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  pivot: PivotType;
  value: string;
  linkedCaseId?: string | null;
  timeRange: PivotTimeRange;
  history: PivotHistoryEntry[];
}

export interface PivotRouteSuccess {
  ok: true;
  activeTenantId: string;
  history: PivotHistoryEntry[];
  timeRange: PivotTimeRange;
  nextPivot: PivotType | null;
  caseContext: PivotCaseContext;
  scopedBody: Record<string, unknown>;
}

export interface PivotRouteFailure {
  ok: false;
  status: number;
  error: {
    code: string;
    message: string;
  };
}

export type PivotRouteResult = PivotRouteSuccess | PivotRouteFailure;

export interface PivotRouteClient {
  pivot(request: PivotRouteRequest): Promise<PivotRouteResult>;
}

export interface PivotActionState {
  memberships: PivotMembership[];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  activeTenantId: string | null;
  history: PivotHistoryState;
  latestScopedBody: Record<string, unknown> | null;
  caseContext: PivotCaseContext;
}

export interface PivotActionInput {
  pivot: PivotType;
  value: string;
  linkedCaseId?: string | null;
}

export type OrderedPivotInputs = Partial<
  Record<
    PivotType,
    {
      value: string;
      linkedCaseId?: string | null;
    }
  >
>;

export function createPivotActionState(input: {
  memberships: PivotMembership[];
  timeRange: PivotTimeRange;
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
}): PivotActionState {
  return {
    memberships: input.memberships.map((membership) => ({ ...membership })),
    requestedTenantId: input.requestedTenantId ?? null,
    lastUsedTenantId: input.lastUsedTenantId ?? null,
    activeTenantId: null,
    history: createPivotHistoryState(input.timeRange),
    latestScopedBody: null,
    caseContext: { type: "none" },
  };
}

function expectedPivot(history: PivotHistoryState): PivotType {
  const expected = PIVOT_ORDER[history.entries.length];
  if (!expected) {
    throw new PivotHistoryError("PIVOT_ORDER_INVALID", "pivot sequence already completed");
  }
  return expected;
}

export async function runPivotAction(
  state: PivotActionState,
  action: PivotActionInput,
  client: PivotRouteClient,
): Promise<PivotActionState> {
  const expected = expectedPivot(state.history);
  if (action.pivot !== expected) {
    throw new PivotHistoryError(
      "PIVOT_ORDER_INVALID",
      `expected pivot ${expected}, received ${action.pivot}`,
    );
  }

  const response = await client.pivot({
    memberships: state.memberships,
    requestedTenantId: state.requestedTenantId,
    lastUsedTenantId: state.lastUsedTenantId,
    pivot: action.pivot,
    value: action.value,
    linkedCaseId: action.linkedCaseId,
    timeRange: state.history.timeRange,
    history: state.history.entries,
  });

  if (!response.ok) {
    throw new Error(`${response.error.code}: ${response.error.message}`);
  }

  if (
    response.timeRange.from !== state.history.timeRange.from ||
    response.timeRange.to !== state.history.timeRange.to
  ) {
    throw new Error("pivot route returned a different time range");
  }

  validatePivotHistory(response.history);

  return {
    ...state,
    activeTenantId: response.activeTenantId,
    history: createPivotHistoryState(state.history.timeRange, response.history),
    latestScopedBody: response.scopedBody,
    caseContext: response.caseContext,
  };
}

export async function executeOrderedPivotActions(
  state: PivotActionState,
  orderedInputs: OrderedPivotInputs,
  client: PivotRouteClient,
): Promise<PivotActionState> {
  let nextState = state;
  for (const pivot of PIVOT_ORDER) {
    const action = orderedInputs[pivot];
    if (!action) {
      continue;
    }
    nextState = await runPivotAction(
      nextState,
      {
        pivot,
        value: action.value,
        linkedCaseId: action.linkedCaseId,
      },
      client,
    );
  }
  return nextState;
}
