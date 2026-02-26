import { BuiltInRole, isBuiltInRole } from "../../../../packages/authz-core/src/role-matrix";

export type DashboardPersona = "analyst" | "lead" | "manager";

export interface PersonaResolution {
  role: BuiltInRole;
  activePersona: DashboardPersona;
  availablePersonas: DashboardPersona[];
  fallbackApplied: boolean;
}

export class UnsupportedDashboardRoleError extends Error {
  readonly code = "ROLE_NOT_SUPPORTED";

  constructor(role: string) {
    super(`dashboard role "${role}" is not supported`);
    this.name = "UnsupportedDashboardRoleError";
  }
}

const ROLE_PERSONA_ACCESS: Record<
  BuiltInRole,
  { primary: DashboardPersona; available: DashboardPersona[] }
> = {
  analyst: {
    primary: "analyst",
    available: ["analyst"],
  },
  auditor: {
    primary: "lead",
    available: ["lead", "analyst"],
  },
  tenant_admin: {
    primary: "manager",
    available: ["manager", "lead", "analyst"],
  },
  platform_admin: {
    primary: "manager",
    available: ["manager", "lead"],
  },
};

export function resolveDashboardPersona(
  roleInput: string,
  requestedPersona?: DashboardPersona | null,
): PersonaResolution {
  if (!isBuiltInRole(roleInput)) {
    throw new UnsupportedDashboardRoleError(roleInput);
  }

  const role = roleInput;
  const access = ROLE_PERSONA_ACCESS[role];
  const requested = requestedPersona ?? null;

  if (requested && access.available.includes(requested)) {
    return {
      role,
      activePersona: requested,
      availablePersonas: [...access.available],
      fallbackApplied: false,
    };
  }

  return {
    role,
    activePersona: access.primary,
    availablePersonas: [...access.available],
    fallbackApplied: Boolean(requested),
  };
}
