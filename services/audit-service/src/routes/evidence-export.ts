import { createHash } from "node:crypto";

import { AuditEvent } from "../audit-event-schema";
import { buildHashChain, stableStringify } from "../evidence/hash-chain";
import { signManifest, SignatureEnvelope } from "../evidence/signature";

export type EvidenceExportRole = "platform_admin" | "tenant_admin" | "auditor";

export interface EvidenceExportActor {
  userId: string;
  role: EvidenceExportRole;
  tenantId: string | null;
}

export interface EvidenceExportRequest {
  actor: EvidenceExportActor;
  tenantId?: string;
  platformWide?: boolean;
  exportedAt: string;
}

export interface EvidenceExportJob {
  exportId: string;
  exportedAt: string;
  actorUserId: string;
  scope: "platform" | "tenant";
  tenantId: string | null;
  recordCount: number;
  manifestHash: string;
}

export interface EvidenceManifest {
  packageVersion: "evidence-v1";
  exportId: string;
  exportedAt: string;
  scope: "platform" | "tenant";
  tenantId: string | null;
  sections: {
    auditTrail: number;
    incidentLog: number;
    exportHistory: number;
  };
  chainOfCustody: {
    batches: ReturnType<typeof buildHashChain>;
    terminalHash: string | null;
  };
  signing: SignatureEnvelope;
}

export interface EvidenceExportResponse {
  status: 200;
  contentType: "application/json";
  body: {
    manifest: EvidenceManifest;
    artifacts: {
      jsonl: string;
      csv: string;
    };
    exportJob: EvidenceExportJob;
  };
}

interface TenantScope {
  mode: "tenant";
  tenantId: string;
}

interface PlatformScope {
  mode: "platform";
}

type ExportScope = TenantScope | PlatformScope;

export class EvidenceExportAuthorizationError extends Error {
  readonly code = "EVIDENCE_EXPORT_FORBIDDEN";

  constructor(message: string) {
    super(message);
    this.name = "EvidenceExportAuthorizationError";
  }
}

export interface EvidenceExportRouteDependencies {
  readEvents(): AuditEvent[];
  sign: {
    keyId: string;
    privateKeyPem: string;
  };
}

function resolveScope(request: EvidenceExportRequest): ExportScope {
  const requestedTenantId = request.tenantId?.trim();

  if (request.actor.role === "platform_admin") {
    if (requestedTenantId) {
      return { mode: "tenant", tenantId: requestedTenantId };
    }

    return { mode: "platform" };
  }

  const actorTenantId = request.actor.tenantId;
  if (!actorTenantId) {
    throw new EvidenceExportAuthorizationError("tenant-scoped role is missing tenant context");
  }

  if (request.platformWide) {
    throw new EvidenceExportAuthorizationError("tenant-scoped role cannot request platform-wide export");
  }

  if (requestedTenantId && requestedTenantId !== actorTenantId) {
    throw new EvidenceExportAuthorizationError("tenant-scoped role cannot export another tenant");
  }

  return { mode: "tenant", tenantId: actorTenantId };
}

function filterByScope(events: AuditEvent[], scope: ExportScope): AuditEvent[] {
  if (scope.mode === "platform") {
    return events.filter((event) => event.scope.tenantId === null || event.scope.platformWide);
  }

  return events.filter((event) => event.scope.tenantId === scope.tenantId);
}

function isIncidentEvent(event: AuditEvent): boolean {
  const action = event.action.toLowerCase();
  return action.includes("warning") || action.includes("critical") || action.includes("recovered") || action.includes("incident");
}

function toJsonl(records: readonly unknown[]): string {
  if (records.length === 0) {
    return "";
  }

  return `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;
}

function escapeCsv(value: string): string {
  if (!/[",\n]/.test(value)) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}

function toCsv(records: readonly Record<string, unknown>[]): string {
  const header = ["section", "id", "occurred_at", "tenant_id", "category", "action", "payload"].join(",");

  const rows = records.map((record) =>
    [
      String(record.section ?? ""),
      String(record.id ?? ""),
      String(record.occurredAt ?? ""),
      String(record.tenantId ?? ""),
      String(record.category ?? ""),
      String(record.action ?? ""),
      stableStringify(record.payload ?? null),
    ]
      .map(escapeCsv)
      .join(","),
  );

  return [header, ...rows].join("\n");
}

export function registerEvidenceExportRoutes(dependencies: EvidenceExportRouteDependencies) {
  const exportJobs: EvidenceExportJob[] = [];

  return {
    exportEvidencePackage(request: EvidenceExportRequest): EvidenceExportResponse {
      const scope = resolveScope(request);
      const scopedEvents = filterByScope(dependencies.readEvents(), scope);
      const incidentEvents = scopedEvents.filter(isIncidentEvent);

      const exportHistoryRecords = exportJobs.map((job) => ({
        kind: "export_history",
        exportId: job.exportId,
        exportedAt: job.exportedAt,
        actorUserId: job.actorUserId,
        scope: job.scope,
        tenantId: job.tenantId,
        recordCount: job.recordCount,
        manifestHash: job.manifestHash,
      }));

      const auditTrailRecords = scopedEvents.map((event) => ({
        kind: "audit_trail",
        event,
      }));

      const incidentRecords = incidentEvents.map((event) => ({
        kind: "incident_log",
        event,
      }));

      const chainBatches = buildHashChain([auditTrailRecords, incidentRecords, exportHistoryRecords]);
      const terminalHash = chainBatches.at(-1)?.batchHash ?? null;

      const scopeName = scope.mode;
      const tenantId = scope.mode === "tenant" ? scope.tenantId : null;

      const manifestPayload = {
        packageVersion: "evidence-v1",
        exportedAt: request.exportedAt,
        scope: scopeName,
        tenantId,
        sections: {
          auditTrail: auditTrailRecords.length,
          incidentLog: incidentRecords.length,
          exportHistory: exportHistoryRecords.length,
        },
        chainOfCustody: {
          batches: chainBatches,
          terminalHash,
        },
      } as const;

      const exportId = createHash("sha256")
        .update(
          `${request.exportedAt}|${request.actor.userId}|${scopeName}|${tenantId ?? "platform"}|${chainBatches.length}|${exportJobs.length}`,
        )
        .digest("hex");

      const signature = signManifest({
        payload: {
          exportId,
          ...manifestPayload,
        },
        privateKeyPem: dependencies.sign.privateKeyPem,
        keyId: dependencies.sign.keyId,
      });

      const manifest: EvidenceManifest = {
        ...manifestPayload,
        exportId,
        signing: signature,
      };

      const packageRecords = [
        ...auditTrailRecords.map((record) => ({
          section: "audit_trail",
          id: record.event.eventId,
          occurredAt: record.event.occurredAt,
          tenantId: record.event.scope.tenantId,
          category: record.event.category,
          action: record.event.action,
          payload: record.event,
        })),
        ...incidentRecords.map((record) => ({
          section: "incident_log",
          id: record.event.eventId,
          occurredAt: record.event.occurredAt,
          tenantId: record.event.scope.tenantId,
          category: record.event.category,
          action: record.event.action,
          payload: record.event,
        })),
        ...exportHistoryRecords.map((record) => ({
          section: "export_history",
          id: record.exportId,
          occurredAt: record.exportedAt,
          tenantId: record.tenantId,
          category: "export_job",
          action: "exported",
          payload: record,
        })),
      ];

      const exportJob: EvidenceExportJob = {
        exportId,
        exportedAt: request.exportedAt,
        actorUserId: request.actor.userId,
        scope: scopeName,
        tenantId,
        recordCount: packageRecords.length,
        manifestHash: terminalHash ?? "",
      };

      exportJobs.push(structuredClone(exportJob));

      return {
        status: 200,
        contentType: "application/json",
        body: {
          manifest,
          artifacts: {
            jsonl: toJsonl(packageRecords),
            csv: toCsv(packageRecords),
          },
          exportJob: structuredClone(exportJob),
        },
      };
    },
    listExportJobs(): EvidenceExportJob[] {
      return exportJobs.map((job) => structuredClone(job));
    },
  };
}
