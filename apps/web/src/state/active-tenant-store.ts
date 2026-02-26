export interface AuthorizedTenant {
  tenant_id: string;
  display_name: string;
}

export interface InvestigationContext {
  queryText: string;
  filters: Record<string, string>;
  selectedEntities: string[];
  cachedResultIds: string[];
}

export interface ActiveTenantSnapshot {
  authorizedTenants: AuthorizedTenant[];
  activeTenantId: string | null;
  lastUsedTenantId: string | null;
  contextVersion: number;
  investigation: InvestigationContext;
}

export interface TenantStoreEvent {
  type: "context-reset" | "tenant-set" | "query-dispatched";
  tenantId: string | null;
  contextVersion: number;
  order: number;
}

export interface TenantScopedQueryRequest {
  tenantId: string;
  queryText: string;
  contextVersion: number;
}

export const EMPTY_INVESTIGATION_CONTEXT: InvestigationContext = {
  queryText: "",
  filters: {},
  selectedEntities: [],
  cachedResultIds: [],
};

function cloneInvestigationContext(context: InvestigationContext): InvestigationContext {
  return {
    queryText: context.queryText,
    filters: { ...context.filters },
    selectedEntities: [...context.selectedEntities],
    cachedResultIds: [...context.cachedResultIds],
  };
}

function cloneAuthorizedTenants(tenants: AuthorizedTenant[]): AuthorizedTenant[] {
  return tenants.map((tenant) => ({ ...tenant }));
}

export class UnknownTenantSelectionError extends Error {
  constructor(tenantId: string) {
    super(`tenant ${tenantId} is not authorized for this analyst`);
    this.name = "UnknownTenantSelectionError";
  }
}

export class MissingActiveTenantError extends Error {
  constructor() {
    super("active tenant must be selected before query execution");
    this.name = "MissingActiveTenantError";
  }
}

export class ActiveTenantStore {
  private readonly authorizedTenantsById = new Map<string, AuthorizedTenant>();
  private readonly eventLog: TenantStoreEvent[] = [];
  private eventOrder = 0;

  private state: ActiveTenantSnapshot;

  constructor(
    authorizedTenants: AuthorizedTenant[],
    initialActiveTenantId: string | null = null,
    initialLastUsedTenantId: string | null = null,
  ) {
    for (const tenant of authorizedTenants) {
      this.authorizedTenantsById.set(tenant.tenant_id, { ...tenant });
    }

    const initialActiveTenant = initialActiveTenantId?.trim() ?? null;
    if (initialActiveTenant && !this.authorizedTenantsById.has(initialActiveTenant)) {
      throw new UnknownTenantSelectionError(initialActiveTenant);
    }

    const initialLastUsedTenant = initialLastUsedTenantId?.trim() ?? initialActiveTenant;
    if (initialLastUsedTenant && !this.authorizedTenantsById.has(initialLastUsedTenant)) {
      throw new UnknownTenantSelectionError(initialLastUsedTenant);
    }

    this.state = {
      authorizedTenants: cloneAuthorizedTenants(authorizedTenants),
      activeTenantId: initialActiveTenant,
      lastUsedTenantId: initialLastUsedTenant,
      contextVersion: 0,
      investigation: cloneInvestigationContext(EMPTY_INVESTIGATION_CONTEXT),
    };
  }

  getSnapshot(): ActiveTenantSnapshot {
    return {
      authorizedTenants: cloneAuthorizedTenants(this.state.authorizedTenants),
      activeTenantId: this.state.activeTenantId,
      lastUsedTenantId: this.state.lastUsedTenantId,
      contextVersion: this.state.contextVersion,
      investigation: cloneInvestigationContext(this.state.investigation),
    };
  }

  getEvents(): TenantStoreEvent[] {
    return this.eventLog.map((event) => ({ ...event }));
  }

  primeInvestigationContext(input: Partial<InvestigationContext>): void {
    if (typeof input.queryText === "string") {
      this.state.investigation.queryText = input.queryText;
    }
    if (input.filters) {
      this.state.investigation.filters = { ...input.filters };
    }
    if (input.selectedEntities) {
      this.state.investigation.selectedEntities = [...input.selectedEntities];
    }
    if (input.cachedResultIds) {
      this.state.investigation.cachedResultIds = [...input.cachedResultIds];
    }
  }

  resetTenantContext(): void {
    this.state.contextVersion += 1;
    this.state.investigation = cloneInvestigationContext(EMPTY_INVESTIGATION_CONTEXT);
    this.recordEvent("context-reset");
  }

  setActiveTenant(tenantId: string): ActiveTenantSnapshot {
    const normalizedTenantId = tenantId.trim();
    if (!this.authorizedTenantsById.has(normalizedTenantId)) {
      throw new UnknownTenantSelectionError(normalizedTenantId);
    }

    if (this.state.activeTenantId !== normalizedTenantId) {
      this.resetTenantContext();
      this.state.activeTenantId = normalizedTenantId;
      this.state.lastUsedTenantId = normalizedTenantId;
      this.recordEvent("tenant-set");
    }

    return this.getSnapshot();
  }

  dispatchQuery<T>(
    queryText: string,
    execute: (request: TenantScopedQueryRequest) => T,
  ): T {
    const activeTenantId = this.state.activeTenantId;
    if (!activeTenantId) {
      throw new MissingActiveTenantError();
    }

    this.state.investigation.queryText = queryText;
    const request: TenantScopedQueryRequest = {
      tenantId: activeTenantId,
      queryText,
      contextVersion: this.state.contextVersion,
    };

    this.recordEvent("query-dispatched");
    return execute(request);
  }

  private recordEvent(type: TenantStoreEvent["type"]): void {
    this.eventOrder += 1;
    this.eventLog.push({
      type,
      tenantId: this.state.activeTenantId,
      contextVersion: this.state.contextVersion,
      order: this.eventOrder,
    });
  }
}
