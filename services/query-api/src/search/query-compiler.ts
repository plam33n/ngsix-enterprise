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

export interface SearchQueryValidationIssue {
  reason: "UNTERMINATED_QUOTE" | "UNBALANCED_PARENTHESES";
  position: number;
  message: string;
}

export const DEFAULT_SEARCH_SORT: Array<Record<string, "asc" | "desc">> = [
  { "@timestamp": "desc" },
  { "event.id": "asc" },
];

function normalizeQueryText(queryText?: string | null): string | null {
  if (typeof queryText !== "string") {
    return null;
  }

  const trimmed = queryText.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function validateSearchQueryText(
  queryText?: string | null,
): SearchQueryValidationIssue | null {
  const normalized = normalizeQueryText(queryText);
  if (!normalized) {
    return null;
  }

  let quoteOpen = false;
  let escapeNext = false;
  let parenthesesDepth = 0;

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === "\\") {
      escapeNext = true;
      continue;
    }

    if (char === "\"") {
      quoteOpen = !quoteOpen;
      continue;
    }

    if (quoteOpen) {
      continue;
    }

    if (char === "(") {
      parenthesesDepth += 1;
      continue;
    }

    if (char === ")") {
      if (parenthesesDepth === 0) {
        return {
          reason: "UNBALANCED_PARENTHESES",
          position: index,
          message: "search query contains an unmatched closing parenthesis",
        };
      }
      parenthesesDepth -= 1;
    }
  }

  if (quoteOpen) {
    return {
      reason: "UNTERMINATED_QUOTE",
      position: normalized.length,
      message: "search query contains an unterminated quote",
    };
  }

  if (parenthesesDepth > 0) {
    return {
      reason: "UNBALANCED_PARENTHESES",
      position: normalized.length,
      message: "search query contains an unmatched opening parenthesis",
    };
  }

  return null;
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
        "@timestamp": {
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
  compiled.sort = Array.isArray(input.sort) && input.sort.length > 0 ? input.sort : DEFAULT_SEARCH_SORT;

  return compiled;
}
