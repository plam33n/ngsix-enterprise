import {
  INGEST_ERROR_CATEGORIES,
  IngestErrorCategory,
  IngestErrorReasonCode,
  INGEST_ERROR_REASON_CODES,
} from "../../../packages/ingest-contracts/src/ingest-error-codes";
import { SourceAttributedRawEnvelope } from "../../../packages/ingest-contracts/src/source-envelope";

export const DLQ_SEGMENTS = [...INGEST_ERROR_CATEGORIES] as const;
export type DlqSegment = (typeof DLQ_SEGMENTS)[number];

export interface DlqRouteRequest {
  envelope: SourceAttributedRawEnvelope;
  reasonCode: IngestErrorReasonCode;
  attempt: number;
  failureMessage?: string;
  routedAt?: string;
  poison?: boolean;
  recoveryMode?: "automatic" | "manual";
}

export interface DlqRoutedEvent {
  segment: DlqSegment;
  reasonCode: IngestErrorReasonCode;
  attempt: number;
  poison: boolean;
  recoveryMode: "automatic" | "manual";
  routedAt: string;
  rawEnvelope: SourceAttributedRawEnvelope;
  failureMessage?: string;
}

function toDlqSegment(category: IngestErrorCategory): DlqSegment {
  if (DLQ_SEGMENTS.includes(category)) {
    return category;
  }
  return "transport";
}

export function resolveDlqSegment(reasonCode: IngestErrorReasonCode): DlqSegment {
  const definition = INGEST_ERROR_REASON_CODES[reasonCode];
  return toDlqSegment(definition.category);
}

export function routeToDlq(request: DlqRouteRequest): DlqRoutedEvent {
  const segment = resolveDlqSegment(request.reasonCode);
  const defaultRecoveryMode = segment === "parse" || segment === "schema" || request.poison
    ? "manual"
    : "automatic";

  return {
    segment,
    reasonCode: request.reasonCode,
    attempt: request.attempt,
    poison: request.poison ?? false,
    recoveryMode: request.recoveryMode ?? defaultRecoveryMode,
    routedAt: request.routedAt ?? new Date().toISOString(),
    rawEnvelope: request.envelope,
    failureMessage: request.failureMessage,
  };
}
