export interface SearchTableColumn {
  key: string;
  label: string;
  mandatory: boolean;
}

export const DEFAULT_SEARCH_COLUMNS: SearchTableColumn[] = [
  { key: "@timestamp", label: "Timestamp", mandatory: true },
  { key: "tenant_id", label: "Tenant", mandatory: true },
  { key: "event.id", label: "Event ID", mandatory: true },
  { key: "event.category", label: "Category", mandatory: true },
  { key: "host.name", label: "Host", mandatory: true },
  { key: "user.name", label: "User", mandatory: true },
  { key: "source.ip", label: "Source IP", mandatory: true },
  { key: "rule.id", label: "Rule ID", mandatory: true },
];

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readPath(record: Record<string, unknown>, path: string): unknown {
  const segments = path.split(".");
  let cursor: unknown = record;
  for (const segment of segments) {
    const next = asRecord(cursor)[segment];
    if (next === undefined) {
      return null;
    }
    cursor = next;
  }
  return cursor ?? null;
}

export function reorderColumns(current: string[], next: string[]): string[] {
  const currentSet = new Set(current);
  if (next.length !== current.length || next.some((key) => !currentSet.has(key))) {
    throw new Error("column reorder must preserve exact column set");
  }
  return [...next];
}

export function buildSearchTableRows(
  columns: string[],
  items: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return items.map((item) => {
    const row: Record<string, unknown> = {};
    for (const column of columns) {
      row[column] = readPath(item, column);
    }
    return row;
  });
}
