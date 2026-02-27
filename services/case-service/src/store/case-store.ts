import {
  CaseStatus,
  EscalationPayload,
  assertCaseTransition,
  validateEscalationPayload,
} from "../domain/case";
import {
  CaseTimelineEvent,
  CaseTimelineStore,
  InMemoryCaseTimelineStore,
} from "./case-timeline-store";

export interface CaseRecord {
  tenantId: string;
  caseId: string;
  title: string;
  status: CaseStatus;
  ownerUserId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastEscalation: EscalationPayload | null;
}

export interface CreateCaseInput {
  tenantId: string;
  caseId: string;
  title: string;
  actorUserId: string;
}

export interface AssignmentInput {
  tenantId: string;
  caseId: string;
  expectedVersion: number;
  actorUserId: string;
  assignedToUserId: string;
}

export interface StatusChangeInput {
  tenantId: string;
  caseId: string;
  expectedVersion: number;
  actorUserId: string;
  nextStatus: CaseStatus;
}

export interface AddNoteInput {
  tenantId: string;
  caseId: string;
  expectedVersion: number;
  actorUserId: string;
  noteBody: string;
}

export interface EscalateCaseInput {
  tenantId: string;
  caseId: string;
  expectedVersion: number;
  actorUserId: string;
  payload: EscalationPayload;
}

export class CaseStoreNotFoundError extends Error {
  readonly code = "CASE_NOT_FOUND";

  constructor(caseId: string) {
    super(`case ${caseId} was not found`);
    this.name = "CaseStoreNotFoundError";
  }
}

export class CaseStoreVersionConflictError extends Error {
  readonly code = "CASE_VERSION_CONFLICT";

  constructor(caseId: string, expectedVersion: number, actualVersion: number) {
    super(`case ${caseId} expected version ${expectedVersion}, got ${actualVersion}`);
    this.name = "CaseStoreVersionConflictError";
  }
}

export class CaseStoreValidationError extends Error {
  readonly code = "CASE_STORE_VALIDATION_FAILED";

  constructor(message: string) {
    super(message);
    this.name = "CaseStoreValidationError";
  }
}

interface CaseStoreDependencies {
  now?: () => string;
  idGenerator?: () => string;
  timelineStore?: CaseTimelineStore;
}

export class InMemoryCaseStore {
  private readonly caseHeads = new Map<string, CaseRecord>();
  private readonly sequenceByCase = new Map<string, number>();
  private readonly timelineStore: CaseTimelineStore;
  private readonly now: () => string;
  private readonly idGenerator: () => string;
  private idCounter = 0;

  constructor(dependencies: CaseStoreDependencies = {}) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.idGenerator = dependencies.idGenerator ?? (() => {
      this.idCounter += 1;
      return `case-event-${this.idCounter}`;
    });
    this.timelineStore = dependencies.timelineStore ?? new InMemoryCaseTimelineStore();
  }

  createCase(input: CreateCaseInput): CaseRecord {
    const tenantId = normalizeNonEmpty(input.tenantId, "tenantId");
    const caseId = normalizeNonEmpty(input.caseId, "caseId");
    const actorUserId = normalizeNonEmpty(input.actorUserId, "actorUserId");
    const title = normalizeNonEmpty(input.title, "title");
    const key = this.toKey(tenantId, caseId);
    if (this.caseHeads.has(key)) {
      throw new CaseStoreValidationError(`case ${caseId} already exists`);
    }

    const now = this.now();
    const caseHead: CaseRecord = {
      tenantId,
      caseId,
      title,
      status: "open",
      ownerUserId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      lastEscalation: null,
    };

    const sequenceNo = this.nextSequenceNo(tenantId, caseId);
    const createdEvent: CaseTimelineEvent = {
      tenantId,
      caseId,
      eventId: this.idGenerator(),
      sequenceNo,
      actorUserId,
      occurredAt: now,
      eventType: "case_created",
      statusTo: "open",
    };

    this.timelineStore.append(createdEvent);
    this.caseHeads.set(key, cloneCaseRecord(caseHead));
    return cloneCaseRecord(caseHead);
  }

  assignCase(input: AssignmentInput): CaseRecord {
    const assignedToUserId = normalizeNonEmpty(input.assignedToUserId, "assignedToUserId");
    return this.mutateCase(input, (current, now, eventId, sequenceNo) => ({
      caseHead: {
        ...current,
        ownerUserId: assignedToUserId,
        version: current.version + 1,
        updatedAt: now,
      },
      event: {
        tenantId: current.tenantId,
        caseId: current.caseId,
        eventId,
        sequenceNo,
        actorUserId: input.actorUserId,
        occurredAt: now,
        eventType: "case_assigned",
        assignedToUserId,
      },
    }));
  }

  changeStatus(input: StatusChangeInput): CaseRecord {
    return this.mutateCase(input, (current, now, eventId, sequenceNo) => {
      if (current.status === input.nextStatus) {
        throw new CaseStoreValidationError("status transition must change status");
      }
      assertCaseTransition(current.status, input.nextStatus);

      return {
        caseHead: {
          ...current,
          status: input.nextStatus,
          version: current.version + 1,
          updatedAt: now,
        },
        event: {
          tenantId: current.tenantId,
          caseId: current.caseId,
          eventId,
          sequenceNo,
          actorUserId: input.actorUserId,
          occurredAt: now,
          eventType: "case_status_changed",
          statusFrom: current.status,
          statusTo: input.nextStatus,
        },
      };
    });
  }

  addNote(input: AddNoteInput): CaseRecord {
    const noteBody = normalizeNonEmpty(input.noteBody, "noteBody");
    return this.mutateCase(input, (current, now, eventId, sequenceNo) => ({
      caseHead: {
        ...current,
        version: current.version + 1,
        updatedAt: now,
      },
      event: {
        tenantId: current.tenantId,
        caseId: current.caseId,
        eventId,
        sequenceNo,
        actorUserId: input.actorUserId,
        occurredAt: now,
        eventType: "case_note_added",
        noteBody,
      },
    }));
  }

  escalateCase(input: EscalateCaseInput): CaseRecord {
    const escalation = validateEscalationPayload(input.payload);
    return this.mutateCase(input, (current, now, eventId, sequenceNo) => {
      if (current.status === "escalated") {
        throw new CaseStoreValidationError("case is already escalated");
      }
      assertCaseTransition(current.status, "escalated");

      return {
        caseHead: {
          ...current,
          status: "escalated",
          version: current.version + 1,
          updatedAt: now,
          lastEscalation: escalation,
        },
        event: {
          tenantId: current.tenantId,
          caseId: current.caseId,
          eventId,
          sequenceNo,
          actorUserId: input.actorUserId,
          occurredAt: now,
          eventType: "case_escalated",
          escalation,
        },
      };
    });
  }

  getCase(tenantId: string, caseId: string): CaseRecord | null {
    const key = this.toKey(tenantId, caseId);
    const found = this.caseHeads.get(key);
    return found ? cloneCaseRecord(found) : null;
  }

  listTimeline(tenantId: string, caseId: string): CaseTimelineEvent[] {
    return this.timelineStore.list(tenantId, caseId);
  }

  private mutateCase(
    input:
      | AssignmentInput
      | StatusChangeInput
      | AddNoteInput
      | EscalateCaseInput,
    mutator: (
      current: CaseRecord,
      now: string,
      eventId: string,
      sequenceNo: number,
    ) => { caseHead: CaseRecord; event: CaseTimelineEvent },
  ): CaseRecord {
    const tenantId = normalizeNonEmpty(input.tenantId, "tenantId");
    const caseId = normalizeNonEmpty(input.caseId, "caseId");
    const actorUserId = normalizeNonEmpty(input.actorUserId, "actorUserId");
    const key = this.toKey(tenantId, caseId);
    const existing = this.caseHeads.get(key);
    if (!existing) {
      throw new CaseStoreNotFoundError(caseId);
    }
    if (input.expectedVersion !== existing.version) {
      throw new CaseStoreVersionConflictError(caseId, input.expectedVersion, existing.version);
    }

    const lockedCurrent = cloneCaseRecord(existing);
    const now = this.now();
    const sequenceNo = this.nextSequenceNo(tenantId, caseId);
    const eventId = this.idGenerator();
    const mutated = mutator(lockedCurrent, now, eventId, sequenceNo);
    const event = {
      ...mutated.event,
      actorUserId,
      occurredAt: now,
    } as CaseTimelineEvent;

    this.timelineStore.append(event);
    this.caseHeads.set(key, cloneCaseRecord(mutated.caseHead));
    return cloneCaseRecord(mutated.caseHead);
  }

  private nextSequenceNo(tenantId: string, caseId: string): number {
    const key = this.toKey(tenantId, caseId);
    const current = this.sequenceByCase.get(key) ?? 0;
    const next = current + 1;
    this.sequenceByCase.set(key, next);
    return next;
  }

  private toKey(tenantId: string, caseId: string): string {
    return `${tenantId}:${caseId}`;
  }
}

function cloneCaseRecord(caseHead: CaseRecord): CaseRecord {
  return {
    ...caseHead,
    lastEscalation: caseHead.lastEscalation
      ? {
          ...caseHead.lastEscalation,
          destination: {
            ...caseHead.lastEscalation.destination,
          },
        }
      : null,
  };
}

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new CaseStoreValidationError(`${field} is required`);
  }
  return normalized;
}
