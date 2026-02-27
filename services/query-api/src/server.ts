import {
  AlertQueueClaimMutator,
  AlertQueueDetailFetcher,
  AlertQueueListFetcher,
  AlertQueueStatusMutator,
  handleAlertQueueClaimRequest,
  handleAlertQueueListRequest,
  handleAlertQueueStatusUpdateRequest,
} from "./routes/alert-queue";
import { QueryTenantMembership } from "./tenant-context";

export type QueryApiHttpMethod = "GET" | "POST";

export interface QueryApiRequest {
  method: QueryApiHttpMethod;
  path: string;
  memberships: QueryTenantMembership[];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

export type QueryApiResponse<T> = {
  status: number;
  body: T;
};

export interface QueryApiServerDependencies {
  fetchQueue: AlertQueueListFetcher;
  fetchQueueDetail: AlertQueueDetailFetcher;
  claimAlert: AlertQueueClaimMutator;
  updateAlertStatus: AlertQueueStatusMutator;
}

export interface QueryApiServer {
  handle(request: QueryApiRequest): Promise<QueryApiResponse<unknown>>;
}

const ALERT_QUEUE_STATUSES = new Set([
  "new",
  "in_progress",
  "escalated",
  "resolved",
  "false_positive",
]);

function parsePath(path: string): string[] {
  return path
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function toNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is number => typeof item === "number" && Number.isFinite(item));
}

function toNumberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") {
    return {};
  }
  const record = value as Record<string, unknown>;
  const numeric: Record<string, number> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === "number" && Number.isFinite(entry)) {
      numeric[key] = entry;
    }
  }
  return numeric;
}

function notFound(path: string): QueryApiResponse<unknown> {
  return {
    status: 404,
    body: {
      ok: false,
      error: {
        code: "QUERY_ROUTE_NOT_FOUND",
        message: `no query-api route matches ${path}`,
      },
    },
  };
}

export function createQueryApiServer(dependencies: QueryApiServerDependencies): QueryApiServer {
  return {
    async handle(request) {
      const segments = parsePath(request.path);

      if (
        request.method === "GET" &&
        segments.length === 2 &&
        segments[0] === "alerts" &&
        segments[1] === "queue"
      ) {
        const result = await handleAlertQueueListRequest(
          {
            memberships: request.memberships,
            requestedTenantId: request.requestedTenantId,
            lastUsedTenantId: request.lastUsedTenantId,
            ownerId:
              typeof request.query?.ownerId === "string" ? request.query.ownerId : undefined,
            statuses: toStringArray(request.query?.statuses).filter((status) =>
              ALERT_QUEUE_STATUSES.has(status),
            ) as Array<"new" | "in_progress" | "escalated" | "resolved" | "false_positive">,
            severities: toNumberArray(request.query?.severities),
            limit: typeof request.query?.limit === "number" ? request.query.limit : undefined,
            cursor: typeof request.query?.cursor === "string" ? request.query.cursor : undefined,
            now: typeof request.query?.now === "string" ? request.query.now : undefined,
            weights: toNumberRecord(request.query?.weights),
          },
          dependencies.fetchQueue,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "alerts" &&
        segments[2] === "claim"
      ) {
        const alertId = segments[1] ?? "";
        const actorUserId =
          typeof request.body?.actorUserId === "string" ? request.body.actorUserId : "";
        const result = await handleAlertQueueClaimRequest(
          {
            memberships: request.memberships,
            requestedTenantId: request.requestedTenantId,
            lastUsedTenantId: request.lastUsedTenantId,
            actorUserId,
            alertId,
          },
          dependencies.fetchQueueDetail,
          dependencies.claimAlert,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "alerts" &&
        segments[2] === "status"
      ) {
        const alertId = segments[1] ?? "";
        const status = typeof request.body?.status === "string" ? request.body.status : "";
        const result = await handleAlertQueueStatusUpdateRequest(
          {
            memberships: request.memberships,
            requestedTenantId: request.requestedTenantId,
            lastUsedTenantId: request.lastUsedTenantId,
            alertId,
            status,
          },
          dependencies.fetchQueueDetail,
          dependencies.updateAlertStatus,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      return notFound(request.path);
    },
  };
}
