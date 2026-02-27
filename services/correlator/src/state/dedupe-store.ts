export interface DedupeStoreRecord {
  dedupeKey: string;
  alertId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  duplicateCount: number;
}

export interface DedupeRegistration {
  dedupeKey: string;
  alertId: string;
  occurredAt: string;
}

export interface DedupeRegistrationResult {
  isDuplicate: boolean;
  record: DedupeStoreRecord;
}

export interface DedupeStore {
  register(entry: DedupeRegistration): DedupeRegistrationResult;
  get(dedupeKey: string): DedupeStoreRecord | null;
}

function parseTimestamp(value: string): number {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`timestamp must be valid ISO-8601: ${value}`);
  }
  return parsed;
}

export class InMemoryDedupeStore implements DedupeStore {
  private readonly entries = new Map<string, DedupeStoreRecord>();

  register(entry: DedupeRegistration): DedupeRegistrationResult {
    parseTimestamp(entry.occurredAt);
    const existing = this.entries.get(entry.dedupeKey);

    if (!existing) {
      const created: DedupeStoreRecord = {
        dedupeKey: entry.dedupeKey,
        alertId: entry.alertId,
        firstSeenAt: entry.occurredAt,
        lastSeenAt: entry.occurredAt,
        duplicateCount: 0,
      };
      this.entries.set(entry.dedupeKey, created);
      return {
        isDuplicate: false,
        record: structuredClone(created),
      };
    }

    const updated: DedupeStoreRecord = {
      ...existing,
      lastSeenAt: entry.occurredAt,
      duplicateCount: existing.duplicateCount + 1,
    };
    this.entries.set(entry.dedupeKey, updated);
    return {
      isDuplicate: true,
      record: structuredClone(updated),
    };
  }

  get(dedupeKey: string): DedupeStoreRecord | null {
    const found = this.entries.get(dedupeKey);
    return found ? structuredClone(found) : null;
  }
}

