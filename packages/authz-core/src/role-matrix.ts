export const BUILT_IN_ROLES = {
  platform_admin: {
    id: "platform_admin",
    label: "Platform Admin",
    tenantScoped: false,
  },
  tenant_admin: {
    id: "tenant_admin",
    label: "Tenant Admin",
    tenantScoped: true,
  },
  analyst: {
    id: "analyst",
    label: "Analyst",
    tenantScoped: true,
  },
  auditor: {
    id: "auditor",
    label: "Auditor",
    tenantScoped: true,
  },
} as const;

export type BuiltInRole = keyof typeof BUILT_IN_ROLES;

export class CustomRoleNotSupportedError extends Error {
  readonly code = "CUSTOM_ROLE_NOT_SUPPORTED";

  constructor(role: string) {
    super(`custom role "${role}" is not supported in v1`);
    this.name = "CustomRoleNotSupportedError";
  }
}

export function isBuiltInRole(role: string): role is BuiltInRole {
  return role in BUILT_IN_ROLES;
}

export function assertBuiltInRole(role: string): asserts role is BuiltInRole {
  if (!isBuiltInRole(role)) {
    throw new CustomRoleNotSupportedError(role);
  }
}

export interface AssignmentPolicyInput {
  actorRole: BuiltInRole;
  actorTenantId: string | null;
  targetTenantId: string;
  nextRole: BuiltInRole;
}

export function canAssignRole(input: AssignmentPolicyInput): boolean {
  const { actorRole, actorTenantId, targetTenantId, nextRole } = input;

  if (actorRole === "platform_admin") {
    return true;
  }

  if (actorRole !== "tenant_admin") {
    return false;
  }

  if (actorTenantId !== targetTenantId) {
    return false;
  }

  return nextRole !== "platform_admin";
}

export interface TenantLifecyclePolicyInput {
  actorRole: BuiltInRole;
  actorTenantId: string | null;
  targetTenantId: string;
}

export function canManageTenantLifecycle(input: TenantLifecyclePolicyInput): boolean {
  const { actorRole, actorTenantId, targetTenantId } = input;
  if (actorRole === "platform_admin") {
    return true;
  }

  return actorRole === "tenant_admin" && actorTenantId === targetTenantId;
}
