export const INGEST_ERROR_TAXONOMY_VERSION = "1.0.0" as const;

export const INGEST_ERROR_CATEGORIES = [
  "parse",
  "schema",
  "enrichment",
  "transport",
] as const;

export type IngestErrorCategory = (typeof INGEST_ERROR_CATEGORIES)[number];

export interface IngestErrorCodeDefinition {
  code: string;
  category: IngestErrorCategory;
  retryable: boolean;
  message: string;
}

export const INGEST_ERROR_REASON_CODES = {
  INGEST_PARSE_INVALID_PAYLOAD: {
    code: "INGEST_PARSE_INVALID_PAYLOAD",
    category: "parse",
    retryable: false,
    message: "raw payload cannot be parsed for the declared source parser",
  },
  INGEST_PARSE_UNSUPPORTED_FORMAT: {
    code: "INGEST_PARSE_UNSUPPORTED_FORMAT",
    category: "parse",
    retryable: false,
    message: "raw payload format is not supported by the selected parser",
  },
  INGEST_SCHEMA_REQUIRED_FIELD_MISSING: {
    code: "INGEST_SCHEMA_REQUIRED_FIELD_MISSING",
    category: "schema",
    retryable: false,
    message: "normalized event is missing one or more canonical required fields",
  },
  INGEST_SCHEMA_TYPE_MISMATCH: {
    code: "INGEST_SCHEMA_TYPE_MISMATCH",
    category: "schema",
    retryable: false,
    message: "normalized event field types do not match the canonical schema contract",
  },
  INGEST_ENRICHMENT_LOOKUP_FAILED: {
    code: "INGEST_ENRICHMENT_LOOKUP_FAILED",
    category: "enrichment",
    retryable: true,
    message: "required enrichment lookup failed",
  },
  INGEST_ENRICHMENT_TIMEOUT: {
    code: "INGEST_ENRICHMENT_TIMEOUT",
    category: "enrichment",
    retryable: true,
    message: "enrichment step timed out before completion",
  },
  INGEST_TRANSPORT_DELIVERY_FAILED: {
    code: "INGEST_TRANSPORT_DELIVERY_FAILED",
    category: "transport",
    retryable: true,
    message: "normalized event delivery to the next transport stage failed",
  },
  INGEST_TRANSPORT_TIMEOUT: {
    code: "INGEST_TRANSPORT_TIMEOUT",
    category: "transport",
    retryable: true,
    message: "transport stage timed out before an acknowledgement was received",
  },
} as const satisfies Record<string, IngestErrorCodeDefinition>;

export type IngestErrorReasonCode = keyof typeof INGEST_ERROR_REASON_CODES;
