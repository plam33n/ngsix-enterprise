import { AuditEvent } from "../audit-event-schema";

export type AuditExportRole = "platform_admin" | "tenant_admin" | "auditor";
export type AuditExportFormat = "jsonl" | "csv";

export interface AuditExportActor {
  userId: string;
  role: AuditExportRole;
  tenantId: string | null;
}

export interface AuditExportRequest {
  actor: AuditExportActor;
  format: AuditExportFormat;
  tenantId?: string;
  platformWide?: boolean;
}

export interface AuditExportResponse {
  status: 200;
  contentType: "application/x-ndjson" | "text/csv";
  body: string;
  recordCount: number;
}

interface TenantScope {
  mode: "tenant";
  tenantId: string;
}

interface PlatformScope {
  mode: "platform";
}

type ExportScope = TenantScope | PlatformScope;

export class AuditExportAuthorizationError extends Error {
  readonly code = "AUDIT_EXPORT_FORBIDDEN";

  constructor(message: string) {
    super(message);
    this.name = "AuditExportAuthorizationError";
  }
}

export class UnsupportedAuditExportFormatError extends Error {
  readonly code = "UNSUPPORTED_AUDIT_EXPORT_FORMAT";

  constructor(format: string) {
    super(`audit export format \"${format}\" is not supported`);
    this.name = "UnsupportedAuditExportFormatError";
  }
}

export interface AuditExportRouteDependencies {
  readEvents(): AuditEvent[];
}

function resolveScope(request: AuditExportRequest): ExportScope {
  const requestedTenantId = request.tenantId?.trim();

  if (request.actor.role === "platform_admin") {
    if (requestedTenantId) {
      return { mode: "tenant", tenantId: requestedTenantId };
    }
    return { mode: "platform" };
  }

  const actorTenantId = request.actor.tenantId;
  if (!actorTenantId) {
    throw new AuditExportAuthorizationError("tenant-scoped role is missing tenant context");
  }

  if (request.platformWide) {
    throw new AuditExportAuthorizationError("tenant-scoped role cannot request platform-wide export");
  }

  if (requestedTenantId && requestedTenantId !== actorTenantId) {
    throw new AuditExportAuthorizationError("tenant-scoped role cannot export another tenant");
  }

  return { mode: "tenant", tenantId: actorTenantId };
}

function assertFormat(format: string): asserts format is AuditExportFormat {
  if (format !== "jsonl" && format !== "csv") {
    throw new UnsupportedAuditExportFormatError(format);
  }
}

function filterByScope(events: AuditEvent[], scope: ExportScope): AuditEvent[] {
  if (scope.mode === "platform") {
    return events.filter((event) => event.scope.tenantId === null || event.scope.platformWide);
  }

  return events.filter((event) => event.scope.tenantId === scope.tenantId);
}

function escapeCsv(value: string): string {
  if (!/[",\n]/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

function eventToCsvRow(event: AuditEvent): string {
  const columns = [
    event.eventId,
    String(event.version),
    event.category,
    event.action,
    event.occurredAt,
    event.actor.userId,
    event.actor.role,
    event.actor.tenantId ?? "",
    event.scope.tenantId ?? "",
    event.scope.resourceType,
    event.scope.resourceId,
    event.scope.platformWide ? "true" : "false",
    event.evidence.requestId,
    event.evidence.correlationId ?? "",
    event.evidence.reason ?? "",
  ];

  return columns.map(escapeCsv).join(",");
}

function toCsv(events: AuditEvent[]): string {
  const header = [
    "event_id",
    "version",
    "category",
    "action",
    "occurred_at",
    "actor_user_id",
    "actor_role",
    "actor_tenant_id",
    "scope_tenant_id",
    "scope_resource_type",
    "scope_resource_id",
    "scope_platform_wide",
    "evidence_request_id",
    "evidence_correlation_id",
    "evidence_reason",
  ].join(",");

  return [header, ...events.map(eventToCsvRow)].join("\n");
}

function toJsonl(events: AuditEvent[]): string {
  if (events.length === 0) {
    return "";
  }
  return `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
}

export function registerAuditExportRoutes(dependencies: AuditExportRouteDependencies) {
  return {
    exportAuditRecords(request: AuditExportRequest): AuditExportResponse {
      assertFormat(request.format);
      const scope = resolveScope(request);
      const scopedEvents = filterByScope(dependencies.readEvents(), scope);

      if (request.format === "jsonl") {
        return {
          status: 200,
          contentType: "application/x-ndjson",
          body: toJsonl(scopedEvents),
          recordCount: scopedEvents.length,
        };
      }

      return {
        status: 200,
        contentType: "text/csv",
        body: toCsv(scopedEvents),
        recordCount: scopedEvents.length,
      };
    },
  };
}