export const TENANT_LIFECYCLE_STATES = ["active", "suspended", "archived"] as const;
export type TenantLifecycleState = (typeof TENANT_LIFECYCLE_STATES)[number];

export const BUILT_IN_TENANT_ROLES = [
  "platform_admin",
  "tenant_admin",
  "analyst",
  "auditor",
] as const;
export type BuiltInTenantRole = (typeof BUILT_IN_TENANT_ROLES)[number];

export interface TenantRecord {
  tenant_id: string;
  display_name: string;
  state: TenantLifecycleState;
  created_by: string;
  created_at: Date;
  updated_at: Date;
  archived_at: Date | null;
}

export interface TenantMembershipRecord {
  tenant_id: string;
  user_id: string;
  role: BuiltInTenantRole;
  assigned_by: string;
  assigned_at: Date;
  updated_at: Date;
}

export class TenantStateError extends Error {
  readonly code = "TENANT_WRITE_BLOCKED";

  constructor(
    readonly tenantId: string,
    readonly state: Exclude<TenantLifecycleState, "active">,
  ) {
    super(`tenant ${tenantId} is ${state} and cannot accept write operations`);
    this.name = "TenantStateError";
  }
}

export function isTenantWritable(state: TenantLifecycleState): boolean {
  return state === "active";
}

export function assertTenantWritable(tenantId: string, state: TenantLifecycleState): void {
  if (state === "active") {
    return;
  }
  throw new TenantStateError(tenantId, state);
}
