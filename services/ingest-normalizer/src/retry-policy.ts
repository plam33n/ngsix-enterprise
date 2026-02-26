import {
  IngestErrorCategory,
  IngestErrorReasonCode,
  INGEST_ERROR_REASON_CODES,
} from "../../../packages/ingest-contracts/src/ingest-error-codes";

export const MAX_RETRY_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 1000;

export interface RetryDecisionRequest {
  attempt: number;
  reasonCode: IngestErrorReasonCode;
  category: IngestErrorCategory;
}

export interface RetryScheduledDecision {
  action: "retry";
  maxAttempts: number;
  nextAttempt: number;
  backoffMs: number;
  poison: false;
  manualRecoveryOnly: false;
}

export interface RetryDlqDecision {
  action: "dlq";
  maxAttempts: number;
  nextAttempt: number;
  backoffMs: 0;
  poison: boolean;
  manualRecoveryOnly: boolean;
}

export type RetryDecision = RetryScheduledDecision | RetryDlqDecision;

function normalizeAttempt(attempt: number): number {
  if (!Number.isFinite(attempt)) {
    return 1;
  }
  return Math.max(1, Math.floor(attempt));
}

function isRetryable(reasonCode: IngestErrorReasonCode, category: IngestErrorCategory): boolean {
  const definition = INGEST_ERROR_REASON_CODES[reasonCode];
  return definition.category === category && definition.retryable;
}

function calculateExponentialBackoff(attempt: number): number {
  const exponent = Math.max(0, attempt - 1);
  return BASE_BACKOFF_MS * 2 ** exponent;
}

export function classifyRetryDecision(request: RetryDecisionRequest): RetryDecision {
  const attempt = normalizeAttempt(request.attempt);
  const retryable = isRetryable(request.reasonCode, request.category);

  if (!retryable) {
    return {
      action: "dlq",
      maxAttempts: MAX_RETRY_ATTEMPTS,
      nextAttempt: attempt,
      backoffMs: 0,
      poison: false,
      manualRecoveryOnly: true,
    };
  }

  if (attempt >= MAX_RETRY_ATTEMPTS) {
    return {
      action: "dlq",
      maxAttempts: MAX_RETRY_ATTEMPTS,
      nextAttempt: attempt,
      backoffMs: 0,
      poison: true,
      manualRecoveryOnly: true,
    };
  }

  return {
    action: "retry",
    maxAttempts: MAX_RETRY_ATTEMPTS,
    nextAttempt: attempt + 1,
    backoffMs: calculateExponentialBackoff(attempt),
    poison: false,
    manualRecoveryOnly: false,
  };
}
