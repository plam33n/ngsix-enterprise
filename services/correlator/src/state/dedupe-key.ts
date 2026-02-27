export const DEFAULT_DEDUPE_BUCKET_MS = 5 * 60 * 1000;

export interface DedupeKeyInput {
  ruleId: string;
  tenantId: string;
  entityKey: string;
  eventTime: string;
  bucketMs?: number;
}

export interface DedupeTuple {
  ruleId: string;
  tenantId: string;
  entityKey: string;
  timeBucket: string;
}

function normalizeKeyPart(value: string): string {
  const next = value.trim();
  if (next.length === 0) {
    throw new Error("dedupe key fields must not be empty");
  }
  return next;
}

export function computeTimeBucket(eventTime: string, bucketMs = DEFAULT_DEDUPE_BUCKET_MS): string {
  const eventMs = Date.parse(eventTime);
  if (Number.isNaN(eventMs)) {
    throw new Error(`eventTime must be valid ISO-8601: ${eventTime}`);
  }
  if (!Number.isFinite(bucketMs) || bucketMs <= 0) {
    throw new Error("bucketMs must be greater than zero");
  }

  const bucket = Math.floor(eventMs / bucketMs) * bucketMs;
  return new Date(bucket).toISOString();
}

export function buildDedupeTuple(input: DedupeKeyInput): DedupeTuple {
  return {
    ruleId: normalizeKeyPart(input.ruleId),
    tenantId: normalizeKeyPart(input.tenantId),
    entityKey: normalizeKeyPart(input.entityKey),
    timeBucket: computeTimeBucket(input.eventTime, input.bucketMs),
  };
}

export function buildDedupeKey(input: DedupeKeyInput): string {
  const tuple = buildDedupeTuple(input);
  return `${tuple.ruleId}|${tuple.tenantId}|${tuple.entityKey}|${tuple.timeBucket}`;
}

