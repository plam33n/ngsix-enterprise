import { OpenSearchQueryBody } from "./query-scope";

type Primitive = string | number | boolean;

export interface SearchQuickFilter {
  field: string;
  value?: Primitive;
  values?: Primitive[];
}

export interface SearchTimeRangeInput {
  from: string;
  to: string;
}

export interface SearchCompileInput {
  queryText?: string | null;
  quickFilters?: SearchQuickFilter[];
  timeRange?: SearchTimeRangeInput | null;
  size?: number;
  from?: number;
  sort?: Array<Record<string, "asc" | "desc">>;
}

function normalizeQueryText(queryText?: string | null): string | null {
  if (typeof queryText !== "string") {
    return null;
  }

  const trimmed = queryText.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeQuickFilters(filters?: SearchQuickFilter[]): SearchQuickFilter[] {
  if (!Array.isArray(filters)) {
    return [];
  }

  return filters
    .filter((filter) => {
      if (!filter || typeof filter.field !== "string") {
        return false;
      }
      const field = filter.field.trim();
      if (!field) {
        return false;
      }
      const hasValue = filter.value !== undefined;
      const hasValues = Array.isArray(filter.values) && filter.values.length > 0;
      return hasValue || hasValues;
    })
    .map((filter) => ({
      field: filter.field.trim(),
      value: filter.value,
      values: Array.isArray(filter.values) ? filter.values : undefined,
    }))
    .sort((left, right) => left.field.localeCompare(right.field));
}

export function compileSearchQuery(input: SearchCompileInput): OpenSearchQueryBody {
  const queryText = normalizeQueryText(input.queryText);
  const quickFilters = normalizeQuickFilters(input.quickFilters);
  const filters: Array<Record<string, unknown>> = [];
  const must: Array<Record<string, unknown>> = [];

  if (queryText) {
    must.push({
      simple_query_string: {
        query: queryText,
        fields: ["*"],
        default_operator: "and",
        lenient: true,
      },
    });
  }

  for (const filter of quickFilters) {
    if (filter.values && filter.values.length > 0) {
      filters.push({ terms: { [filter.field]: filter.values } });
      continue;
    }

    if (filter.value !== undefined) {
      filters.push({ term: { [filter.field]: filter.value } });
    }
  }

  if (input.timeRange?.from && input.timeRange.to) {
    filters.push({
      range: {
        time: {
          gte: input.timeRange.from,
          lte: input.timeRange.to,
          format: "strict_date_optional_time",
        },
      },
    });
  }

  const compiled: OpenSearchQueryBody = {
    query: {
      bool: {
        must: must.length > 0 ? must : [{ match_all: {} }],
        filter: filters,
      },
    },
  };

  if (typeof input.size === "number" && Number.isFinite(input.size)) {
    compiled.size = Math.max(1, Math.floor(input.size));
  }
  if (typeof input.from === "number" && Number.isFinite(input.from)) {
    compiled.from = Math.max(0, Math.floor(input.from));
  }
  if (Array.isArray(input.sort) && input.sort.length > 0) {
    compiled.sort = input.sort;
  }

  return compiled;
}
