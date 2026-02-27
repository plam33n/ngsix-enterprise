export const CASE_STATUSES = [
  "open",
  "investigating",
  "waiting_external",
  "escalated",
  "closed",
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export const CASE_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type CaseSeverity = (typeof CASE_SEVERITIES)[number];

export interface EscalationDestination {
  owner: string;
  tier: string;
}

export interface EscalationPayload {
  reason: string;
  targetSeverity: CaseSeverity;
  destination: EscalationDestination;
}

export class CaseDomainError extends Error {
  constructor(
    readonly code:
      | "CASE_STATUS_TRANSITION_INVALID"
      | "CASE_ESCALATION_INVALID"
      | "CASE_STATUS_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "CaseDomainError";
  }
}

const ALLOWED_TRANSITIONS: Record<CaseStatus, ReadonlySet<CaseStatus>> = {
  open: new Set(["investigating", "waiting_external", "escalated", "closed"]),
  investigating: new Set(["waiting_external", "escalated", "closed"]),
  waiting_external: new Set(["investigating", "escalated", "closed"]),
  escalated: new Set(["investigating", "waiting_external", "closed"]),
  closed: new Set(),
};

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new CaseDomainError("CASE_ESCALATION_INVALID", `${field} is required`);
  }
  return normalized;
}

export function assertCaseStatus(status: string): asserts status is CaseStatus {
  if (!CASE_STATUSES.includes(status as CaseStatus)) {
    throw new CaseDomainError("CASE_STATUS_INVALID", `unsupported case status: ${status}`);
  }
}

export function assertCaseTransition(current: CaseStatus, next: CaseStatus): void {
  if (current === next) {
    return;
  }

  const allowed = ALLOWED_TRANSITIONS[current];
  if (!allowed.has(next)) {
    throw new CaseDomainError(
      "CASE_STATUS_TRANSITION_INVALID",
      `transition ${current} -> ${next} is not allowed`,
    );
  }
}

export function validateEscalationPayload(payload: EscalationPayload): EscalationPayload {
  const reason = normalizeNonEmpty(payload.reason, "reason");
  const destinationOwner = normalizeNonEmpty(payload.destination.owner, "destination.owner");
  const destinationTier = normalizeNonEmpty(payload.destination.tier, "destination.tier");
  if (!CASE_SEVERITIES.includes(payload.targetSeverity)) {
    throw new CaseDomainError(
      "CASE_ESCALATION_INVALID",
      `unsupported targetSeverity: ${payload.targetSeverity}`,
    );
  }

  return {
    reason,
    targetSeverity: payload.targetSeverity,
    destination: {
      owner: destinationOwner,
      tier: destinationTier,
    },
  };
}
