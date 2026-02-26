import { IngestSourceType } from "../../../packages/ingest-contracts/src/source-types";

export interface SourceReadinessSnapshot {
  trailingWindowMinutes: number;
  sampleEvents: number;
  parseSuccessRate: number;
  schemaConformanceRate: number;
  transportDeliveryRate: number;
  measuredAt: string;
}

export interface TenantSourceState {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  readiness: SourceReadinessSnapshot;
  enabled: boolean;
  enabledFrom: string | null;
  updatedAt: string;
}

export interface TenantSourceKey {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
}

export interface SourceOnboardingStore {
  getTenantSourceState(key: TenantSourceKey): TenantSourceState | null;
  setTenantSourceState(state: TenantSourceState): TenantSourceState;
  listTenantSourceStates(tenantId: string): TenantSourceState[];
}

export class SourceOnboardingStoreValidationError extends Error {
  readonly code = "INGEST_SOURCE_VALIDATION_FAILED";

  constructor(message: string) {
    super(message);
    this.name = "SourceOnboardingStoreValidationError";
  }
}

function normalizeSourceId(sourceId: string): string {
  const normalized = sourceId.trim();
  if (!normalized) {
    throw new SourceOnboardingStoreValidationError("sourceId is required");
  }
  return normalized;
}

function toSourceKey(key: TenantSourceKey): string {
  return `${key.tenantId}:${key.sourceType}:${normalizeSourceId(key.sourceId).toLowerCase()}`;
}

function cloneState(state: TenantSourceState): TenantSourceState {
  return {
    tenantId: state.tenantId,
    sourceType: state.sourceType,
    sourceId: state.sourceId,
    readiness: { ...state.readiness },
    enabled: state.enabled,
    enabledFrom: state.enabledFrom,
    updatedAt: state.updatedAt,
  };
}

export class InMemorySourceOnboardingStore implements SourceOnboardingStore {
  private readonly states = new Map<string, TenantSourceState>();

  getTenantSourceState(key: TenantSourceKey): TenantSourceState | null {
    const state = this.states.get(toSourceKey(key));
    return state ? cloneState(state) : null;
  }

  setTenantSourceState(state: TenantSourceState): TenantSourceState {
    const sourceId = normalizeSourceId(state.sourceId);
    const next: TenantSourceState = {
      ...state,
      sourceId,
      readiness: { ...state.readiness },
    };
    this.states.set(
      toSourceKey({
        tenantId: next.tenantId,
        sourceType: next.sourceType,
        sourceId: next.sourceId,
      }),
      next,
    );
    return cloneState(next);
  }

  listTenantSourceStates(tenantId: string): TenantSourceState[] {
    return [...this.states.values()]
      .filter((state) => state.tenantId === tenantId)
      .map((state) => cloneState(state));
  }
}
