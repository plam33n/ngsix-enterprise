export interface OpenSearchQueryBody {
  query?: Record<string, unknown>;
  [key: string]: unknown;
}

export class TenantScopeViolationError extends Error {
  readonly code = "CROSS_TENANT_OVERRIDE";

  constructor(message: string) {
    super(message);
    this.name = "TenantScopeViolationError";
  }
}

const CANONICAL_TENANT_FIELD = "tenantId";
const TENANT_FIELD_KEYS = new Set(["tenant_id", "tenantId", "tenant_ids", "tenantIds"]);

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWildcard(input: string): boolean {
  return input.includes("*") || input.includes("?");
}

function extractTenantValues(value: unknown): string[] | null {
  if (typeof value === "string") {
    return [value];
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }

  if (Array.isArray(value)) {
    const flattened = value.flatMap((entry) => extractTenantValues(entry) ?? []);
    return flattened.length > 0 ? flattened : null;
  }

  if (isObjectRecord(value) && Object.prototype.hasOwnProperty.call(value, "value")) {
    return extractTenantValues(value.value);
  }

  return null;
}

function hasDisallowedTenantValue(value: unknown, activeTenantId: string): boolean {
  const extractedValues = extractTenantValues(value);
  if (!extractedValues || extractedValues.length === 0) {
    return true;
  }

  if (extractedValues.length > 1) {
    return true;
  }

  const tenantCandidate = extractedValues[0];
  if (!tenantCandidate) {
    return true;
  }

  if (isWildcard(tenantCandidate)) {
    return true;
  }

  return tenantCandidate !== activeTenantId;
}

function payloadAttemptsTenantOverride(node: unknown, activeTenantId: string): boolean {
  if (Array.isArray(node)) {
    return node.some((entry) => payloadAttemptsTenantOverride(entry, activeTenantId));
  }

  if (!isObjectRecord(node)) {
    return false;
  }

  for (const [key, value] of Object.entries(node)) {
    if (TENANT_FIELD_KEYS.has(key) && hasDisallowedTenantValue(value, activeTenantId)) {
      return true;
    }
    if (payloadAttemptsTenantOverride(value, activeTenantId)) {
      return true;
    }
  }

  return false;
}

function cloneBody<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isTenantClause(clause: unknown): boolean {
  if (!isObjectRecord(clause)) {
    return false;
  }
  for (const [key, value] of Object.entries(clause)) {
    if (TENANT_FIELD_KEYS.has(key)) {
      return true;
    }
    if (isObjectRecord(value) && isTenantClause(value)) {
      return true;
    }
  }
  return false;
}

function ensureBoolQuery(
  query: Record<string, unknown> | undefined,
  activeTenantId: string,
): Record<string, unknown> {
  const tenantFilter = { term: { [CANONICAL_TENANT_FIELD]: activeTenantId } };

  if (!query) {
    return { bool: { filter: [tenantFilter] } };
  }

  const boolNode = isObjectRecord(query.bool) ? cloneBody(query.bool) : null;
  if (!boolNode) {
    return {
      bool: {
        must: [query],
        filter: [tenantFilter],
      },
    };
  }

  const currentFilter = Array.isArray(boolNode.filter)
    ? boolNode.filter
    : boolNode.filter
      ? [boolNode.filter]
      : [];

  const filterWithoutTenantClauses = currentFilter.filter((clause) => !isTenantClause(clause));
  filterWithoutTenantClauses.push(tenantFilter);
  boolNode.filter = filterWithoutTenantClauses;

  return {
    ...query,
    bool: boolNode,
  };
}

export function applyTenantScope(
  body: OpenSearchQueryBody,
  activeTenantId: string,
): OpenSearchQueryBody {
  const normalizedTenantId = activeTenantId.trim();
  if (!normalizedTenantId) {
    throw new TenantScopeViolationError("active tenant context is required");
  }

  if (payloadAttemptsTenantOverride(body, normalizedTenantId)) {
    throw new TenantScopeViolationError(
      "search payload attempted cross-tenant override or wildcard tenant access",
    );
  }

  const scopedBody = cloneBody(body);
  delete scopedBody.tenant_id;
  delete scopedBody.tenantId;
  delete scopedBody.tenant_ids;
  delete scopedBody.tenantIds;
  scopedBody.query = ensureBoolQuery(scopedBody.query, normalizedTenantId);
  return scopedBody;
}
