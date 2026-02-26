import { createHash } from "node:crypto";

import {
  assertAuditEventCategory,
  AuditEvent,
  AuditEventInput,
  createAuditEvent,
} from "./audit-event-schema";

export const AUDIT_INDEX_ALIAS = "audit-events";

export interface AuditEventStore {
  append(event: AuditEvent): AuditEvent;
  list(): AuditEvent[];
}

export interface CreateAuditWriterOptions {
  store?: AuditEventStore;
}

export class InMemoryAuditEventStore implements AuditEventStore {
  private readonly events: AuditEvent[] = [];

  append(event: AuditEvent): AuditEvent {
    this.events.push(structuredClone(event));
    return structuredClone(event);
  }

  list(): AuditEvent[] {
    return this.events.map((event) => structuredClone(event));
  }
}

export class InvalidAuditActionError extends Error {
  readonly code = "INVALID_AUDIT_ACTION";

  constructor(action: string) {
    super(`audit action \"${action}\" is required`);
    this.name = "InvalidAuditActionError";
  }
}

function normalizeInput(input: AuditEventInput): AuditEventInput {
  return {
    ...input,
    action: input.action.trim(),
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

export function computeAuditEventId(input: AuditEventInput): string {
  const canonical = [
    input.category,
    input.action,
    input.occurredAt,
    input.actor.userId,
    input.actor.role,
    input.actor.tenantId ?? "",
    input.actor.ipAddress ?? "",
    input.actor.userAgent ?? "",
    input.scope.tenantId ?? "",
    input.scope.resourceType,
    input.scope.resourceId,
    input.scope.platformWide ? "1" : "0",
    input.evidence.requestId,
    input.evidence.correlationId ?? "",
    input.evidence.reason ?? "",
    JSON.stringify(input.evidence.before ?? null),
    JSON.stringify(input.evidence.after ?? null),
  ].join("|");

  return createHash("sha256").update(canonical).digest("hex");
}

export class AuditWriter {
  constructor(private readonly store: AuditEventStore) {}

  write(input: AuditEventInput): AuditEvent {
    assertAuditEventCategory(input.category);
    const normalizedInput = normalizeInput(input);

    if (!normalizedInput.action) {
      throw new InvalidAuditActionError(input.action);
    }

    const event = createAuditEvent({
      ...normalizedInput,
      eventId: computeAuditEventId(normalizedInput),
    });

    return this.store.append(event);
  }

  list(): AuditEvent[] {
    return this.store.list();
  }
}

export function createAuditWriter(options: CreateAuditWriterOptions = {}): AuditWriter {
  return new AuditWriter(options.store ?? new InMemoryAuditEventStore());
}
