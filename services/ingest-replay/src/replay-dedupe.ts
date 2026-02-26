import { IngestSourceType } from "../../../packages/ingest-contracts/src/source-types";

// 7 day dedupe window for event_id/fingerprint replay checks.
export const REPLAY_DEDUPE_WINDOW_DAYS = 7 as const;
export const REPLAY_DEDUPE_WINDOW_MS = REPLAY_DEDUPE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

interface ReplayDedupeIdentity {
  tenantId: string;
  sourceType: IngestSourceType;
  eventId?: string | null;
  fingerprint?: string | null;
}

export interface ReplayDedupeStore {
  seenEventIdSince(identity: ReplayDedupeIdentity, since: string): boolean;
  seenFingerprintSince(identity: ReplayDedupeIdentity, since: string): boolean;
  recordReplay(identity: ReplayDedupeIdentity, occurredAt: string): void;
}

export interface ReplayDedupeDecision {
  shouldReplay: boolean;
  reason: "eligible" | "missing-identity" | "duplicate-event_id" | "duplicate-fingerprint";
}

function cleanIdentityValue(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const next = value.trim();
  return next.length > 0 ? next : null;
}

function eventKey(identity: ReplayDedupeIdentity): string | null {
  const eventId = cleanIdentityValue(identity.eventId);
  if (!eventId) {
    return null;
  }
  return `${identity.tenantId}:${identity.sourceType}:event_id:${eventId}`;
}

function fingerprintKey(identity: ReplayDedupeIdentity): string | null {
  const fingerprint = cleanIdentityValue(identity.fingerprint);
  if (!fingerprint) {
    return null;
  }
  return `${identity.tenantId}:${identity.sourceType}:fingerprint:${fingerprint}`;
}

function parseTimestamp(value: string): number {
  return Date.parse(value);
}

export class InMemoryReplayDedupeStore implements ReplayDedupeStore {
  private readonly entries = new Map<string, number[]>();

  seenEventIdSince(identity: ReplayDedupeIdentity, since: string): boolean {
    return this.hasSeenSince(eventKey(identity), since);
  }

  seenFingerprintSince(identity: ReplayDedupeIdentity, since: string): boolean {
    return this.hasSeenSince(fingerprintKey(identity), since);
  }

  recordReplay(identity: ReplayDedupeIdentity, occurredAt: string): void {
    const timestamp = parseTimestamp(occurredAt);
    if (Number.isNaN(timestamp)) {
      throw new Error("occurredAt must be a valid ISO-8601 timestamp");
    }

    this.push(eventKey(identity), timestamp);
    this.push(fingerprintKey(identity), timestamp);
  }

  private hasSeenSince(key: string | null, since: string): boolean {
    if (!key) {
      return false;
    }
    const sinceTs = parseTimestamp(since);
    if (Number.isNaN(sinceTs)) {
      throw new Error("since must be a valid ISO-8601 timestamp");
    }

    const timestamps = this.entries.get(key) ?? [];
    return timestamps.some((entry) => entry >= sinceTs);
  }

  private push(key: string | null, timestamp: number): void {
    if (!key) {
      return;
    }
    const existing = this.entries.get(key) ?? [];
    this.entries.set(key, [...existing, timestamp]);
  }
}

export function shouldReplayEvent(
  identity: ReplayDedupeIdentity,
  dedupeStore: ReplayDedupeStore,
  now: string,
): ReplayDedupeDecision {
  const eventId = cleanIdentityValue(identity.eventId);
  const fingerprint = cleanIdentityValue(identity.fingerprint);

  if (!eventId && !fingerprint) {
    return {
      shouldReplay: false,
      reason: "missing-identity",
    };
  }

  const nowTs = parseTimestamp(now);
  if (Number.isNaN(nowTs)) {
    throw new Error("now must be a valid ISO-8601 timestamp");
  }
  const since = new Date(nowTs - REPLAY_DEDUPE_WINDOW_MS).toISOString();

  if (eventId && dedupeStore.seenEventIdSince(identity, since)) {
    return {
      shouldReplay: false,
      reason: "duplicate-event_id",
    };
  }

  if (fingerprint && dedupeStore.seenFingerprintSince(identity, since)) {
    return {
      shouldReplay: false,
      reason: "duplicate-fingerprint",
    };
  }

  return {
    shouldReplay: true,
    reason: "eligible",
  };
}
