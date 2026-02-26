export const AUDIT_EVENT_VERSION = 1 as const;

export const AUDIT_EVENT_CATEGORIES = [
  "authentication",
  "tenant_configuration",
  "user_configuration",
  "role_configuration",
  "rule_configuration",
] as const;

export type AuditEventCategory = (typeof AUDIT_EVENT_CATEGORIES)[number];

export interface AuditActor {
  userId: string;
  role: string;
  tenantId: string | null;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditScope {
  tenantId: string | null;
  resourceType: "authentication" | "tenant" | "user" | "role" | "rule";
  resourceId: string;
  platformWide: boolean;
}

export interface AuditEvidence {
  requestId: string;
  correlationId?: string;
  reason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface AuditEvent {
  eventId: string;
  version: typeof AUDIT_EVENT_VERSION;
  category: AuditEventCategory;
  action: string;
  occurredAt: string;
  actor: AuditActor;
  scope: AuditScope;
  evidence: AuditEvidence;
}

export interface AuditEventInput {
  category: AuditEventCategory;
  action: string;
  occurredAt: string;
  actor: AuditActor;
  scope: AuditScope;
  evidence: AuditEvidence;
}

export class UnsupportedAuditCategoryError extends Error {
  readonly code = "UNSUPPORTED_AUDIT_CATEGORY";

  constructor(category: string) {
    super(`audit category \"${category}\" is not supported`);
    this.name = "UnsupportedAuditCategoryError";
  }
}

export function isAuditEventCategory(value: string): value is AuditEventCategory {
  return AUDIT_EVENT_CATEGORIES.includes(value as AuditEventCategory);
}

export function assertAuditEventCategory(value: string): asserts value is AuditEventCategory {
  if (!isAuditEventCategory(value)) {
    throw new UnsupportedAuditCategoryError(value);
  }
}

export function createAuditEvent(input: AuditEventInput & { eventId: string }): AuditEvent {
  return {
    eventId: input.eventId,
    version: AUDIT_EVENT_VERSION,
    category: input.category,
    action: input.action,
    occurredAt: input.occurredAt,
    actor: { ...input.actor },
    scope: { ...input.scope },
    evidence: {
      requestId: input.evidence.requestId,
      correlationId: input.evidence.correlationId,
      reason: input.evidence.reason,
      before: input.evidence.before ? { ...input.evidence.before } : undefined,
      after: input.evidence.after ? { ...input.evidence.after } : undefined,
    },
  };
}