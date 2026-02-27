import { CaseStatus, EscalationPayload } from "../domain/case";

export type CaseTimelineEventType =
  | "case_created"
  | "case_assigned"
  | "case_status_changed"
  | "case_note_added"
  | "case_escalated";

interface TimelineEventBase {
  tenantId: string;
  caseId: string;
  eventId: string;
  sequenceNo: number;
  actorUserId: string;
  occurredAt: string;
  eventType: CaseTimelineEventType;
}

export interface CaseCreatedTimelineEvent extends TimelineEventBase {
  eventType: "case_created";
  statusTo: CaseStatus;
}

export interface CaseAssignedTimelineEvent extends TimelineEventBase {
  eventType: "case_assigned";
  assignedToUserId: string;
}

export interface CaseStatusChangedTimelineEvent extends TimelineEventBase {
  eventType: "case_status_changed";
  statusFrom: CaseStatus;
  statusTo: CaseStatus;
}

export interface CaseNoteAddedTimelineEvent extends TimelineEventBase {
  eventType: "case_note_added";
  noteBody: string;
}

export interface CaseEscalatedTimelineEvent extends TimelineEventBase {
  eventType: "case_escalated";
  escalation: EscalationPayload;
}

export type CaseTimelineEvent =
  | CaseCreatedTimelineEvent
  | CaseAssignedTimelineEvent
  | CaseStatusChangedTimelineEvent
  | CaseNoteAddedTimelineEvent
  | CaseEscalatedTimelineEvent;

export interface CaseTimelineStore {
  append(event: CaseTimelineEvent): void;
  list(tenantId: string, caseId: string): CaseTimelineEvent[];
}

export class InMemoryCaseTimelineStore implements CaseTimelineStore {
  private readonly eventsByCase = new Map<string, CaseTimelineEvent[]>();

  append(event: CaseTimelineEvent): void {
    const key = this.toKey(event.tenantId, event.caseId);
    const events = this.eventsByCase.get(key) ?? [];
    events.push(cloneTimelineEvent(event));
    events.sort((left, right) => left.sequenceNo - right.sequenceNo);
    this.eventsByCase.set(key, events);
  }

  list(tenantId: string, caseId: string): CaseTimelineEvent[] {
    const key = this.toKey(tenantId, caseId);
    return (this.eventsByCase.get(key) ?? []).map(cloneTimelineEvent);
  }

  private toKey(tenantId: string, caseId: string): string {
    return `${tenantId}:${caseId}`;
  }
}

function cloneTimelineEvent<TEvent extends CaseTimelineEvent>(event: TEvent): TEvent {
  if (event.eventType !== "case_escalated") {
    return { ...event };
  }

  return {
    ...event,
    escalation: {
      ...event.escalation,
      destination: {
        ...event.escalation.destination,
      },
    },
  };
}
