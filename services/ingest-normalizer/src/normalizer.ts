import {
  IngestErrorCategory,
  IngestErrorReasonCode,
  INGEST_ERROR_REASON_CODES,
} from "../../../packages/ingest-contracts/src/ingest-error-codes";
import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";
import { validateRequiredCanonicalFields } from "../../../packages/normalization-schema/src/ocsf-required-fields";
import { DlqRoutedEvent, routeToDlq } from "./dlq-router";
import { classifyRetryDecision, RetryDecision } from "./retry-policy";
import type { SourceQualityMonitor } from "./source-quality-monitor";

export interface CanonicalNormalizedEvent extends Record<string, unknown> {
  metadata: {
    version: string;
    [key: string]: unknown;
  };
}

export interface NormalizationError extends Error {
  reasonCode?: IngestErrorReasonCode;
}

type MaybePromise<T> = T | Promise<T>;

export type CanonicalMapper = (envelope: SourceAttributedRawEnvelope) => MaybePromise<Record<string, unknown>>;

export interface NormalizeRequest {
  envelope: SourceAttributedRawEnvelope;
  attempt: number;
  mapToCanonical: CanonicalMapper;
  now?: () => string;
  sourceQualityMonitor?: Pick<SourceQualityMonitor, "recordOutcome">;
}

export interface NormalizeSuccess {
  ok: true;
  status: "normalized";
  normalizedEvent: CanonicalNormalizedEvent;
}

export interface NormalizeRetry {
  ok: false;
  status: "retry";
  reasonCode: IngestErrorReasonCode;
  retry: RetryDecision;
  envelope: SourceAttributedRawEnvelope;
}

export interface NormalizeDlq {
  ok: false;
  status: "dlq";
  reasonCode: IngestErrorReasonCode;
  retry: RetryDecision;
  dlq: DlqRoutedEvent;
}

export type NormalizeResult = NormalizeSuccess | NormalizeRetry | NormalizeDlq;

function categoryForReasonCode(reasonCode: IngestErrorReasonCode): IngestErrorCategory {
  return INGEST_ERROR_REASON_CODES[reasonCode].category;
}

function toFailureMessage(error: unknown): string | undefined {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return undefined;
}

function resolveReasonCode(error: unknown): IngestErrorReasonCode {
  if (error && typeof error === "object") {
    const maybeReasonCode = (error as Partial<NormalizationError>).reasonCode;
    if (maybeReasonCode && maybeReasonCode in INGEST_ERROR_REASON_CODES) {
      return maybeReasonCode;
    }
  }
  return "INGEST_TRANSPORT_TIMEOUT";
}

function toRetryOrDlq(
  envelope: SourceAttributedRawEnvelope,
  attempt: number,
  reasonCode: IngestErrorReasonCode,
  failureMessage: string | undefined,
  now?: () => string,
): NormalizeRetry | NormalizeDlq {
  const category = categoryForReasonCode(reasonCode);
  const retry = classifyRetryDecision({
    attempt,
    reasonCode,
    category,
  });

  if (retry.action === "retry") {
    return {
      ok: false,
      status: "retry",
      reasonCode,
      retry,
      envelope,
    };
  }

  const dlq = routeToDlq({
    envelope,
    reasonCode,
    attempt,
    poison: retry.poison,
    recoveryMode: retry.manualRecoveryOnly ? "manual" : "automatic",
    routedAt: now?.(),
    failureMessage,
  });

  return {
    ok: false,
    status: "dlq",
    reasonCode,
    retry,
    dlq,
  };
}

function failureCategoryForResult(result: NormalizeRetry | NormalizeDlq): IngestErrorCategory {
  const category = categoryForReasonCode(result.reasonCode);
  switch (result.status) {
    case "retry":
      return category;
    case "dlq":
      return category;
  }
}

function recordSourceQualitySuccess(request: NormalizeRequest): void {
  request.sourceQualityMonitor?.recordOutcome({
    tenantId: request.envelope.tenantId,
    sourceType: request.envelope.sourceType,
    sourceId: request.envelope.sourceId,
    success: true,
    timestamp: request.envelope.receivedAt,
  });
}

function recordSourceQualityFailure(
  request: NormalizeRequest,
  result: NormalizeRetry | NormalizeDlq,
): void {
  request.sourceQualityMonitor?.recordOutcome({
    tenantId: request.envelope.tenantId,
    sourceType: request.envelope.sourceType,
    sourceId: request.envelope.sourceId,
    success: false,
    timestamp: request.envelope.receivedAt,
    failureCategory: failureCategoryForResult(result),
  });
}

export async function normalizeEnvelope(request: NormalizeRequest): Promise<NormalizeResult> {
  let mappedEvent: Record<string, unknown>;
  try {
    mappedEvent = await request.mapToCanonical(request.envelope);
  } catch (error) {
    const result = toRetryOrDlq(
      request.envelope,
      request.attempt,
      resolveReasonCode(error),
      toFailureMessage(error),
      request.now,
    );
    recordSourceQualityFailure(request, result);
    return result;
  }

  const validation = validateRequiredCanonicalFields(mappedEvent);
  if (!validation.valid) {
    const failureMessage = `missing required canonical fields: ${validation.missingFields.join(", ")}`;
    const reasonCode: IngestErrorReasonCode = "INGEST_SCHEMA_REQUIRED_FIELD_MISSING";

    const result = toRetryOrDlq(
      request.envelope,
      request.attempt,
      reasonCode,
      failureMessage,
      request.now,
    );
    recordSourceQualityFailure(request, result);
    return result;
  }

  recordSourceQualitySuccess(request);

  return {
    ok: true,
    status: "normalized",
    normalizedEvent: mappedEvent as CanonicalNormalizedEvent,
  };
}
