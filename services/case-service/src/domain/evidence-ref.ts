export const EVIDENCE_REF_KINDS = ["event", "artifact"] as const;
export type EvidenceRefKind = (typeof EVIDENCE_REF_KINDS)[number];

export interface EvidenceRef {
  refId: string;
  tenantId: string;
  kind: EvidenceRefKind;
  sourceId: string;
  sourceVersion: number;
  capturedAt: string;
  deepLink: string;
}

export interface EvidenceRefInput {
  tenantId: string;
  kind: EvidenceRefKind;
  sourceId: string;
  sourceVersion: number;
  capturedAt: string;
  deepLink: string;
}

export interface EvidenceCitation {
  refId: string;
  sourceVersion: number;
  deepLink: string;
}

export class EvidenceRefError extends Error {
  constructor(
    readonly code: "EVIDENCE_REF_INVALID" | "EVIDENCE_REF_LINK_TENANT_MISMATCH",
    message: string,
  ) {
    super(message);
    this.name = "EvidenceRefError";
  }
}

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new EvidenceRefError("EVIDENCE_REF_INVALID", `${field} is required`);
  }
  return normalized;
}

function assertValidTimestamp(value: string): void {
  if (Number.isNaN(Date.parse(value))) {
    throw new EvidenceRefError("EVIDENCE_REF_INVALID", "capturedAt must be an ISO timestamp");
  }
}

function assertTenantSafeDeepLink(tenantId: string, deepLink: string): void {
  const encodedTenantId = encodeURIComponent(tenantId);
  const directTenantPath = `/tenants/${tenantId}/`;
  const queryToken = `tenantId=${encodedTenantId}`;
  if (!deepLink.includes(queryToken) && !deepLink.startsWith(directTenantPath)) {
    throw new EvidenceRefError(
      "EVIDENCE_REF_LINK_TENANT_MISMATCH",
      `deepLink must include tenant-safe scope for ${tenantId}`,
    );
  }
}

export function buildEvidenceRefId(
  kind: EvidenceRefKind,
  tenantId: string,
  sourceId: string,
  sourceVersion: number,
): string {
  return `${kind}:${tenantId}:${sourceId}:v${sourceVersion}`;
}

export function createEvidenceRef(input: EvidenceRefInput): EvidenceRef {
  const tenantId = normalizeNonEmpty(input.tenantId, "tenantId");
  const sourceId = normalizeNonEmpty(input.sourceId, "sourceId");
  const capturedAt = normalizeNonEmpty(input.capturedAt, "capturedAt");
  const deepLink = normalizeNonEmpty(input.deepLink, "deepLink");
  if (!EVIDENCE_REF_KINDS.includes(input.kind)) {
    throw new EvidenceRefError("EVIDENCE_REF_INVALID", `unsupported evidence kind: ${input.kind}`);
  }
  if (!Number.isInteger(input.sourceVersion) || input.sourceVersion <= 0) {
    throw new EvidenceRefError("EVIDENCE_REF_INVALID", "sourceVersion must be a positive integer");
  }
  assertValidTimestamp(capturedAt);
  assertTenantSafeDeepLink(tenantId, deepLink);

  return {
    refId: buildEvidenceRefId(input.kind, tenantId, sourceId, input.sourceVersion),
    tenantId,
    kind: input.kind,
    sourceId,
    sourceVersion: input.sourceVersion,
    capturedAt,
    deepLink,
  };
}

export function toEvidenceCitation(ref: EvidenceRef): EvidenceCitation {
  return {
    refId: ref.refId,
    sourceVersion: ref.sourceVersion,
    deepLink: ref.deepLink,
  };
}
