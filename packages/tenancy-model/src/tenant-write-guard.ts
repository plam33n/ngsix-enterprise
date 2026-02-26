import { TenantLifecycleState } from "./tenant";

export class TenantWriteBlockedError extends Error {
  readonly code = "TENANT_WRITE_BLOCKED";

  constructor(
    readonly tenantId: string,
    readonly state: Extract<TenantLifecycleState, "suspended" | "archived">,
  ) {
    super(`tenant ${tenantId} is ${state} and cannot accept write operations`);
    this.name = "TenantWriteBlockedError";
  }
}

export function assertTenantWritable(tenantId: string, state: TenantLifecycleState): void {
  if (state === "active") {
    return;
  }

  if (state === "suspended" || state === "archived") {
    throw new TenantWriteBlockedError(tenantId, state);
  }

  throw new Error(`tenant ${tenantId} has unknown lifecycle state: ${String(state)}`);
}
