import {
  ActiveTenantSnapshot,
  ActiveTenantStore,
  AuthorizedTenant,
} from "../../state/active-tenant-store";

export interface TenantSwitcherOption {
  tenantId: string;
  label: string;
  selected: boolean;
}

export interface TenantSwitcherModel {
  activeTenantId: string | null;
  options: TenantSwitcherOption[];
}

function toSwitcherOptions(
  tenants: AuthorizedTenant[],
  activeTenantId: string | null,
): TenantSwitcherOption[] {
  return tenants.map((tenant) => ({
    tenantId: tenant.tenant_id,
    label: tenant.display_name,
    selected: tenant.tenant_id === activeTenantId,
  }));
}

function toSwitcherModel(snapshot: ActiveTenantSnapshot): TenantSwitcherModel {
  return {
    activeTenantId: snapshot.activeTenantId,
    options: toSwitcherOptions(snapshot.authorizedTenants, snapshot.activeTenantId),
  };
}

export function getTenantSwitcherModel(store: ActiveTenantStore): TenantSwitcherModel {
  return toSwitcherModel(store.getSnapshot());
}

export function setActiveTenant(
  store: ActiveTenantStore,
  tenantId: string,
): TenantSwitcherModel {
  const snapshot = store.setActiveTenant(tenantId);
  return toSwitcherModel(snapshot);
}

export function resetTenantContext(store: ActiveTenantStore): TenantSwitcherModel {
  store.resetTenantContext();
  return toSwitcherModel(store.getSnapshot());
}
