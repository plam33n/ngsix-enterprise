import {
  ActiveTenantContextError,
  ResolveActiveTenantInput,
  resolveActiveTenantContext,
} from "../tenant-context";
import {
  AlertEvidenceSourceEvent,
  AlertMetadata,
  MatchedCondition,
  SequenceStepMatch,
  buildAlertDetailContract,
} from "../alerts/alert-evidence";

export interface PersistedCorrelationAlertRecord {
  alert_id: string;
  tenant_id: string;
  rule_id: string;
  rule_pack?: string;
  rule_pack_id?: string;
  rule_version: number;
  correlation_run_id: string;
  evaluated_at: string;
  created_at: string;
  severity: number;
  explain?: {
    matched_conditions?: MatchedCondition[];
    sequence_steps?: SequenceStepMatch[];
  };
  evidence_events?: AlertEvidenceSourceEvent[];
}

export interface AlertListRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  limit?: number;
  cursor?: string | null;
}

export interface AlertListQueryInput {
  tenantId: string;
  limit: number;
  cursor?: string | null;
}

export interface AlertDetailRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  alertId: string;
}

export interface AlertListData {
  items: PersistedCorrelationAlertRecord[];
  nextCursor: string | null;
}

export type AlertListFetcher = (input: AlertListQueryInput) => Promise<AlertListData> | AlertListData;
export type AlertDetailFetcher = (
  input: { tenantId: string; alertId: string },
) => Promise<PersistedCorrelationAlertRecord | null> | PersistedCorrelationAlertRecord | null;

export interface AlertRouteError {
  ok: false;
  status: 400 | 403 | 404;
  error: {
    code: "TenantContextRequired" | "TenantAccessDenied" | "AlertNotFound";
    message: string;
  };
}

export interface AlertListItemContract {
  alert_id: string;
  tenant_id: string;
  rule_id: string;
  severity: number;
  created_at: string;
  metadata: AlertMetadata;
  explain_summary: string;
  evidence_count: number;
}

export interface AlertDetailContract {
  alert_id: string;
  tenant_id: string;
  rule_id: string;
  severity: number;
  created_at: string;
  metadata: AlertMetadata;
  explain: ReturnType<typeof buildAlertDetailContract>["explain"];
  evidence: ReturnType<typeof buildAlertDetailContract>["evidence"];
}

export interface AlertListRouteSuccess {
  ok: true;
  activeTenantId: string;
  nextCursor: string | null;
  items: AlertListItemContract[];
}

export interface AlertDetailRouteSuccess {
  ok: true;
  activeTenantId: string;
  item: AlertDetailContract;
}

export type AlertListRouteResult = AlertListRouteSuccess | AlertRouteError;
export type AlertDetailRouteResult = AlertDetailRouteSuccess | AlertRouteError;

function mapActiveTenantError(error: ActiveTenantContextError): AlertRouteError {
  if (error.code === "TENANT_CONTEXT_REQUIRED" || error.code === "NO_QUERYABLE_TENANTS") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for alert requests",
      },
    };
  }

  return {
    ok: false,
    status: 403,
    error: {
      code: "TenantAccessDenied",
      message: error.message,
    },
  };
}

function normalizeMetadata(record: PersistedCorrelationAlertRecord): AlertMetadata {
  return {
    rule_pack: record.rule_pack ?? record.rule_pack_id ?? "unknown",
    rule_version: record.rule_version,
    correlation_run_id: record.correlation_run_id,
    evaluated_at: record.evaluated_at,
  };
}

function buildTimeRange(events: AlertEvidenceSourceEvent[]): { from: string; to: string } | undefined {
  if (events.length === 0) {
    return undefined;
  }

  const timestamps = events.map((event) => event.timestamp).sort();
  return {
    from: timestamps[0],
    to: timestamps[timestamps.length - 1],
  };
}

function toDetailContract(record: PersistedCorrelationAlertRecord): AlertDetailContract {
  const evidenceEvents = record.evidence_events ?? [];
  const explain = record.explain ?? {};
  const detail = buildAlertDetailContract({
    metadata: normalizeMetadata(record),
    matchedConditions: explain.matched_conditions ?? [],
    sequenceSteps: explain.sequence_steps ?? [],
    evidenceEvents,
    tenantId: record.tenant_id,
    timeRange: buildTimeRange(evidenceEvents),
  });

  return {
    alert_id: record.alert_id,
    tenant_id: record.tenant_id,
    rule_id: record.rule_id,
    severity: record.severity,
    created_at: record.created_at,
    metadata: detail.metadata,
    explain: detail.explain,
    evidence: detail.evidence,
  };
}

function toListItemContract(record: PersistedCorrelationAlertRecord): AlertListItemContract {
  const detail = toDetailContract(record);
  return {
    alert_id: detail.alert_id,
    tenant_id: detail.tenant_id,
    rule_id: detail.rule_id,
    severity: detail.severity,
    created_at: detail.created_at,
    metadata: detail.metadata,
    explain_summary: detail.explain.summary,
    evidence_count: detail.evidence.items.length,
  };
}

function enforceTenantOwnership(
  activeTenantId: string,
  records: PersistedCorrelationAlertRecord[],
): AlertRouteError | null {
  const crossTenantRecord = records.find((record) => record.tenant_id !== activeTenantId);
  if (!crossTenantRecord) {
    return null;
  }

  return {
    ok: false,
    status: 403,
    error: {
      code: "TenantAccessDenied",
      message: `alert ${crossTenantRecord.alert_id} is outside active tenant scope`,
    },
  };
}

export async function handleAlertListRequest(
  request: AlertListRequest,
  fetchList: AlertListFetcher,
): Promise<AlertListRouteResult> {
  let activeTenant: ReturnType<typeof resolveActiveTenantContext>;
  try {
    activeTenant = resolveActiveTenantContext({
      memberships: request.memberships,
      requestedTenantId: request.requestedTenantId,
      lastUsedTenantId: request.lastUsedTenantId,
    });
  } catch (error) {
    if (error instanceof ActiveTenantContextError) {
      return mapActiveTenantError(error);
    }
    throw error;
  }

  const limit = request.limit && request.limit > 0 ? request.limit : 25;
  const listData = await fetchList({
    tenantId: activeTenant.tenant_id,
    limit,
    cursor: request.cursor,
  });
  const ownershipError = enforceTenantOwnership(activeTenant.tenant_id, listData.items);
  if (ownershipError) {
    return ownershipError;
  }

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    nextCursor: listData.nextCursor,
    items: listData.items.map((record) => toListItemContract(record)),
  };
}

export async function handleAlertDetailRequest(
  request: AlertDetailRequest,
  fetchDetail: AlertDetailFetcher,
): Promise<AlertDetailRouteResult> {
  let activeTenant: ReturnType<typeof resolveActiveTenantContext>;
  try {
    activeTenant = resolveActiveTenantContext({
      memberships: request.memberships,
      requestedTenantId: request.requestedTenantId,
      lastUsedTenantId: request.lastUsedTenantId,
    });
  } catch (error) {
    if (error instanceof ActiveTenantContextError) {
      return mapActiveTenantError(error);
    }
    throw error;
  }

  const record = await fetchDetail({
    tenantId: activeTenant.tenant_id,
    alertId: request.alertId,
  });
  if (!record) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "AlertNotFound",
        message: `alert ${request.alertId} was not found`,
      },
    };
  }

  if (record.tenant_id !== activeTenant.tenant_id) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "TenantAccessDenied",
        message: `alert ${request.alertId} is outside active tenant scope`,
      },
    };
  }

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    item: toDetailContract(record),
  };
}
