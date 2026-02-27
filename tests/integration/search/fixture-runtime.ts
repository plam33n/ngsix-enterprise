import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface FixtureEvent {
  tenant_id: string;
  "@timestamp": string;
  event: {
    id: string;
    category: string;
  };
  host?: {
    name?: string | null;
  };
  user?: {
    name?: string | null;
  };
  source?: {
    ip?: string | null;
  };
  rule?: {
    id?: string | null;
  };
}

interface FixtureDataset {
  dataset_version: string;
  events: FixtureEvent[];
}

interface FixtureExpectations {
  dataset_version: string;
  expectations: Array<{
    name: string;
    tenant_id: string;
    query: string;
    page_size: number;
    ordered_event_ids: string[];
    page_1_event_ids?: string[];
    page_2_event_ids?: string[];
  }>;
}

function parseJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function loadFixtureDataset(): FixtureDataset {
  return parseJson<FixtureDataset>(
    join(process.cwd(), "infra/fixtures/search/deterministic-search-fixtures.json"),
  );
}

export function loadFixtureExpectations(): FixtureExpectations {
  return parseJson<FixtureExpectations>(
    join(process.cwd(), "infra/fixtures/search/expected-search-results.json"),
  );
}

export function getExpectation(name: string) {
  const expectations = loadFixtureExpectations();
  const found = expectations.expectations.find((entry) => entry.name === name);
  if (!found) {
    throw new Error(`fixture expectation not found: ${name}`);
  }
  return found;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function extractQuery(body: Record<string, unknown>): string {
  const bool = asRecord(asRecord(body.query).bool);
  const must = asArray(bool.must);
  const first = must[0];
  const query = asRecord(asRecord(first).simple_query_string).query;
  return typeof query === "string" ? query.trim() : "";
}

function extractRange(body: Record<string, unknown>): { from: number; to: number } | null {
  const bool = asRecord(asRecord(body.query).bool);
  const filters = asArray(bool.filter);
  for (const filter of filters) {
    const timestamp = asRecord(asRecord(filter).range)["@timestamp"];
    if (!timestamp) {
      continue;
    }
    const gte = asRecord(timestamp).gte;
    const lte = asRecord(timestamp).lte;
    const from = Date.parse(typeof gte === "string" ? gte : "");
    const to = Date.parse(typeof lte === "string" ? lte : "");
    if (Number.isFinite(from) && Number.isFinite(to)) {
      return { from, to };
    }
  }
  return null;
}

function eventMatchesToken(event: FixtureEvent, token: string): boolean {
  const [field, rawValue] = token.split(":");
  const value = rawValue?.trim();
  if (!field || !value) {
    return true;
  }

  switch (field.trim()) {
    case "event.category":
      return event.event.category === value;
    case "event.id":
      return event.event.id === value;
    case "host.name":
      return (event.host?.name ?? "") === value;
    case "user.name":
      return (event.user?.name ?? "") === value;
    default:
      return true;
  }
}

function matchesQuery(event: FixtureEvent, query: string): boolean {
  const normalized = query.trim();
  if (!normalized) {
    return true;
  }
  return normalized
    .split(/\s+AND\s+/i)
    .map((token) => token.trim())
    .every((token) => eventMatchesToken(event, token));
}

function toStableItem(event: FixtureEvent): Record<string, unknown> {
  return {
    tenant_id: event.tenant_id,
    "@timestamp": event["@timestamp"],
    event: {
      id: event.event.id,
      category: event.event.category,
    },
    host: {
      name: event.host?.name ?? null,
    },
    user: {
      name: event.user?.name ?? null,
    },
    source: {
      ip: event.source?.ip ?? null,
    },
    rule: {
      id: event.rule?.id ?? null,
    },
  };
}

function defaultSort(left: FixtureEvent, right: FixtureEvent): number {
  const timestampCompare = Date.parse(right["@timestamp"]) - Date.parse(left["@timestamp"]);
  if (timestampCompare !== 0) {
    return timestampCompare;
  }
  return left.event.id.localeCompare(right.event.id);
}

export function executeFixtureSearch(input: {
  tenantId: string;
  body: Record<string, unknown>;
}): { total: number; items: Array<Record<string, unknown>> } {
  const query = extractQuery(input.body);
  const range = extractRange(input.body);
  const fromRaw = asRecord(input.body).from;
  const sizeRaw = asRecord(input.body).size;
  const from = typeof fromRaw === "number" ? Math.max(0, Math.floor(fromRaw)) : 0;
  const size = typeof sizeRaw === "number" ? Math.max(1, Math.floor(sizeRaw)) : 25;

  let matches = loadFixtureDataset().events.filter((event) => event.tenant_id === input.tenantId);
  if (range) {
    matches = matches.filter((event) => {
      const timestamp = Date.parse(event["@timestamp"]);
      return timestamp >= range.from && timestamp <= range.to;
    });
  }
  matches = matches.filter((event) => matchesQuery(event, query));
  matches.sort(defaultSort);

  const items = matches.slice(from, from + size).map(toStableItem);
  return {
    total: matches.length,
    items,
  };
}
