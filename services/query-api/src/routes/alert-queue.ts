import {
  ActiveTenantContextError,
  ResolveActiveTenantInput,
  resolveActiveTenantContext,
} from "../tenant-context";
import {
  computeTriagePriority,
  DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
  TriagePriorityWeights,
} from "../alerts/triage-priority";
import { PersistedCorrelationAlertRecord } from "./alerts";

export const ALERT_STATUS_VALUES = [
  "new",
  "in_progress",
  "escalated",
  "resolved",
  "false_positive",
] as const;

export type AlertStatus = (typeof ALERT_STATUS_VALUES)[number];

export interface AlertQueueRecord extends PersistedCorrelationAlertRecord {
  owner_id?: string | null;
  status?: AlertStatus;
  dedupe_count?: number;
}

export interface AlertQueueListRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  ownerId?: string | "unassigned" | null;
  statuses?: AlertStatus[];
  severities?: number[];
  limit?: number;
  cursor?: string | null;
  now?: string | null;
  weights?: Partial<TriagePriorityWeights>;
}

export interface AlertQueueListQueryInput {
  tenantId: string;
}

export type AlertQueueListFetcher = (
  input: AlertQueueListQueryInput,
) => Promise<AlertQueueRecord[]> | AlertQueueRecord[];

export interface AlertQueueError {
  ok: false;
  status: 400 | 403;
  error: {
    code: "TenantContextRequired" | "TenantAccessDenied" | "InvalidCursor";
    message: string;
  };
}

export interface AlertQueueListItemContract {
  alert_id: string;
  tenant_id: string;
  severity: number;
  created_at: string;
  status: AlertStatus;
  owner_id: string | null;
  dedupe_count: number;
  priority: {
    score: number;
    components: {
      severity: number;
      recency: number;
      dedupe: number;
    };
  };
}

export interface AlertQueueListSuccess {
  ok: true;
  activeTenantId: string;
  nextCursor: string | null;
  items: AlertQueueListItemContract[];
}

export type AlertQueueListResult = AlertQueueListSuccess | AlertQueueError;

interface CursorPayload {
  score: number;
  severity: number;
  createdAtEpoch: number;
  alertId: string;
}

function mapActiveTenantError(error: ActiveTenantContextError): AlertQueueError {
  if (error.code === "TENANT_CONTEXT_REQUIRED" || error.code === "NO_QUERYABLE_TENANTS") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for alert queue requests",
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

function compareCursorTuple(left: CursorPayload, right: CursorPayload): number {
  if (left.score !== right.score) {
    return right.score - left.score;
  }
  if (left.severity !== right.severity) {
    return right.severity - left.severity;
  }
  if (left.createdAtEpoch !== right.createdAtEpoch) {
    return right.createdAtEpoch - left.createdAtEpoch;
  }
  return left.alertId.localeCompare(right.alertId);
}

function decodeCursor(cursor: string | null | undefined): CursorPayload | null | AlertQueueError {
  if (!cursor) {
    return null;
  }

  try {
    const raw = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Partial<CursorPayload>;
    if (
      typeof raw.score !== "number" ||
      typeof raw.severity !== "number" ||
      typeof raw.createdAtEpoch !== "number" ||
      typeof raw.alertId !== "string" ||
      raw.alertId.length === 0
    ) {
      throw new Error("invalid cursor");
    }
    return {
      score: raw.score,
      severity: raw.severity,
      createdAtEpoch: raw.createdAtEpoch,
      alertId: raw.alertId,
    };
  } catch {
    return {
      ok: false,
      status: 400,
      error: {
        code: "InvalidCursor",
        message: "alert queue cursor is invalid",
      },
    };
  }
}

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function normalizeStatus(status: AlertStatus | undefined): AlertStatus {
  return status ?? "new";
}

function normalizeOwner(ownerId: string | null | undefined): string | null {
  return ownerId ?? null;
}

function normalizeDedupeCount(value: number | undefined): number {
  return value && value > 0 ? value : 0;
}

function toCursorPayload(item: AlertQueueListItemContract): CursorPayload {
  return {
    score: item.priority.score,
    severity: item.severity,
    createdAtEpoch: new Date(item.created_at).getTime(),
    alertId: item.alert_id,
  };
}

export async function handleAlertQueueListRequest(
  request: AlertQueueListRequest,
  fetchList: AlertQueueListFetcher,
): Promise<AlertQueueListResult> {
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

  const decodedCursor = decodeCursor(request.cursor);
  if (decodedCursor && "ok" in decodedCursor && decodedCursor.ok === false) {
    return decodedCursor;
  }

  const alerts = await fetchList({
    tenantId: activeTenant.tenant_id,
  });
  const foreignAlert = alerts.find((item) => item.tenant_id !== activeTenant.tenant_id);
  if (foreignAlert) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "TenantAccessDenied",
        message: `alert ${foreignAlert.alert_id} is outside active tenant scope`,
      },
    };
  }

  const now = request.now ? new Date(request.now) : new Date();
  const weights = { ...DEFAULT_TRIAGE_PRIORITY_WEIGHTS, ...(request.weights ?? {}) };
  const filtered = alerts.filter((item) => {
    const status = normalizeStatus(item.status);
    const owner = normalizeOwner(item.owner_id);
    if (request.ownerId === "unassigned" && owner !== null) {
      return false;
    }
    if (request.ownerId && request.ownerId !== "unassigned" && owner !== request.ownerId) {
      return false;
    }
    if (request.statuses && request.statuses.length > 0 && !request.statuses.includes(status)) {
      return false;
    }
    if (request.severities && request.severities.length > 0 && !request.severities.includes(item.severity)) {
      return false;
    }
    return true;
  });

  const ranked = filtered
    .map((item) => {
      const priority = computeTriagePriority(
        {
          alertId: item.alert_id,
          severity: item.severity,
          createdAt: item.created_at,
          dedupeCount: normalizeDedupeCount(item.dedupe_count),
        },
        { now, weights },
      );

      return {
        alert_id: item.alert_id,
        tenant_id: item.tenant_id,
        severity: item.severity,
        created_at: item.created_at,
        status: normalizeStatus(item.status),
        owner_id: normalizeOwner(item.owner_id),
        dedupe_count: normalizeDedupeCount(item.dedupe_count),
        priority: {
          score: priority.score,
          components: priority.components,
        },
      } satisfies AlertQueueListItemContract;
    })
    .sort((left, right) => compareCursorTuple(toCursorPayload(left), toCursorPayload(right)));

  const paged = decodedCursor
    ? ranked.filter((item) => compareCursorTuple(toCursorPayload(item), decodedCursor) > 0)
    : ranked;

  const limit = request.limit && request.limit > 0 ? request.limit : 25;
  const items = paged.slice(0, limit);
  const nextItem = paged.length > limit ? items[items.length - 1] : null;

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    nextCursor: nextItem ? encodeCursor(toCursorPayload(nextItem)) : null,
    items,
  };
}
