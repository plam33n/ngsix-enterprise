import { randomUUID } from "node:crypto";

import {
  assertBuiltInRole,
  BuiltInRole,
  canAssignRole,
  canManageTenantLifecycle,
} from "../../../packages/authz-core/src/role-matrix";
import {
  assertTenantWritable,
  isTenantWritable,
  TenantLifecycleState,
  TenantMembershipRecord,
  TenantRecord,
} from "../../../packages/tenancy-model/src/tenant";

export const TENANT_SQL = {
  createTenant:
    "insert into tenants (tenant_id, display_name, state, created_by) values ($1, $2, $3, $4)",
  updateTenantName: "update tenants set display_name = $2 where tenant_id = $1 returning *",
  updateTenantState:
    "update tenants set state = $2, archived_at = $3 where tenant_id = $1 returning *",
  listTenants: "select * from tenants order by created_at asc",
  upsertMembership:
    "insert into tenant_memberships (tenant_id, user_id, role, assigned_by) values ($1, $2, $3, $4) " +
    "on conflict (tenant_id, user_id) do update set role = excluded.role, assigned_by = excluded.assigned_by, updated_at = now()",
} as const;

export interface ActorContext {
  userId: string;
  role: BuiltInRole;
  tenantId: string | null;
}

export interface TenantControlStore {
  insertTenant(record: TenantRecord): TenantRecord;
  updateTenantName(tenantId: string, displayName: string): TenantRecord;
  updateTenantState(tenantId: string, state: TenantLifecycleState): TenantRecord;
  listTenants(): TenantRecord[];
  getTenant(tenantId: string): TenantRecord | null;
  upsertMembership(record: TenantMembershipRecord): TenantMembershipRecord;
  getMembership(tenantId: string, userId: string): TenantMembershipRecord | null;
  listMemberships(tenantId: string): TenantMembershipRecord[];
}

interface CachedEntitlement {
  role: BuiltInRole;
  tenantState: TenantLifecycleState;
  writable: boolean;
}

export interface EntitlementSnapshot {
  value: CachedEntitlement | null;
  cacheVersion: number;
}

export interface CreateTenantInput {
  displayName: string;
}

export interface AssignTenantRoleInput {
  tenantId: string;
  userId: string;
  role: string;
}

export class AuthorizationError extends Error {
  readonly code = "UNAUTHORIZED";

  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export class TenantNotFoundError extends Error {
  readonly code = "TENANT_NOT_FOUND";

  constructor(tenantId: string) {
    super(`tenant ${tenantId} was not found`);
    this.name = "TenantNotFoundError";
  }
}

export class InvalidTenantTransitionError extends Error {
  readonly code = "INVALID_TENANT_TRANSITION";

  constructor(from: TenantLifecycleState, to: TenantLifecycleState) {
    super(`cannot transition tenant state from ${from} to ${to}`);
    this.name = "InvalidTenantTransitionError";
  }
}

function membershipCacheKey(tenantId: string, userId: string): string {
  return `${tenantId}:${userId}`;
}

export class MembershipService {
  private readonly entitlementCache = new Map<string, CachedEntitlement | null>();
  private readonly entitlementVersions = new Map<string, number>();

  constructor(private readonly store: TenantControlStore) {}

  createTenant(input: CreateTenantInput, actor: ActorContext): TenantRecord {
    if (actor.role !== "platform_admin") {
      throw new AuthorizationError("only platform_admin can create tenants");
    }

    const displayName = input.displayName.trim();
    if (!displayName) {
      throw new Error("displayName is required");
    }

    const now = new Date();
    const tenant: TenantRecord = {
      tenant_id: randomUUID(),
      display_name: displayName,
      state: "active",
      created_by: actor.userId,
      created_at: now,
      updated_at: now,
      archived_at: null,
    };

    return this.store.insertTenant(tenant);
  }

  renameTenant(tenantId: string, displayName: string, actor: ActorContext): TenantRecord {
    const tenant = this.mustGetTenant(tenantId);

    if (
      !canManageTenantLifecycle({
        actorRole: actor.role,
        actorTenantId: actor.tenantId,
        targetTenantId: tenantId,
      })
    ) {
      throw new AuthorizationError("actor cannot rename this tenant");
    }

    assertTenantWritable(tenant.tenant_id, tenant.state);
    return this.store.updateTenantName(tenantId, displayName.trim());
  }

  listTenants(actor: ActorContext): TenantRecord[] {
    if (actor.role === "platform_admin") {
      return this.store.listTenants();
    }
    if (actor.tenantId === null) {
      return [];
    }
    const tenant = this.store.getTenant(actor.tenantId);
    return tenant ? [tenant] : [];
  }

  setTenantState(
    tenantId: string,
    nextState: TenantLifecycleState,
    actor: ActorContext,
  ): TenantRecord {
    const tenant = this.mustGetTenant(tenantId);

    if (
      !canManageTenantLifecycle({
        actorRole: actor.role,
        actorTenantId: actor.tenantId,
        targetTenantId: tenantId,
      })
    ) {
      throw new AuthorizationError("actor cannot update tenant lifecycle");
    }

    if (tenant.state === "archived" && nextState !== "archived") {
      throw new InvalidTenantTransitionError(tenant.state, nextState);
    }

    const updated = this.store.updateTenantState(tenantId, nextState);
    this.invalidateTenantEntitlements(tenantId);
    return updated;
  }

  assignTenantRole(input: AssignTenantRoleInput, actor: ActorContext): TenantMembershipRecord {
    assertBuiltInRole(input.role);
    const tenant = this.mustGetTenant(input.tenantId);
    assertTenantWritable(tenant.tenant_id, tenant.state);

    if (
      !canAssignRole({
        actorRole: actor.role,
        actorTenantId: actor.tenantId,
        targetTenantId: input.tenantId,
        nextRole: input.role,
      })
    ) {
      throw new AuthorizationError("actor cannot assign role in this tenant");
    }

    const now = new Date();
    const membership: TenantMembershipRecord = {
      tenant_id: input.tenantId,
      user_id: input.userId,
      role: input.role,
      assigned_by: actor.userId,
      assigned_at: now,
      updated_at: now,
    };

    const saved = this.store.upsertMembership(membership);
    this.invalidateMembershipEntitlements(input.tenantId, input.userId);
    return saved;
  }

  resolveEntitlements(tenantId: string, userId: string): EntitlementSnapshot {
    const key = membershipCacheKey(tenantId, userId);
    const cacheVersion = this.entitlementVersions.get(key) ?? 0;

    if (this.entitlementCache.has(key)) {
      return { value: this.entitlementCache.get(key) ?? null, cacheVersion };
    }

    const tenant = this.mustGetTenant(tenantId);
    const membership = this.store.getMembership(tenantId, userId);
    const value: CachedEntitlement | null = membership
      ? {
          role: membership.role,
          tenantState: tenant.state,
          writable: isTenantWritable(tenant.state),
        }
      : null;

    this.entitlementCache.set(key, value);
    return { value, cacheVersion };
  }

  private mustGetTenant(tenantId: string): TenantRecord {
    const tenant = this.store.getTenant(tenantId);
    if (!tenant) {
      throw new TenantNotFoundError(tenantId);
    }
    return tenant;
  }

  private invalidateMembershipEntitlements(tenantId: string, userId: string): void {
    const key = membershipCacheKey(tenantId, userId);
    this.entitlementCache.delete(key);
    this.entitlementVersions.set(key, (this.entitlementVersions.get(key) ?? 0) + 1);
  }

  private invalidateTenantEntitlements(tenantId: string): void {
    for (const key of this.entitlementCache.keys()) {
      if (!key.startsWith(`${tenantId}:`)) {
        continue;
      }
      this.entitlementCache.delete(key);
      this.entitlementVersions.set(key, (this.entitlementVersions.get(key) ?? 0) + 1);
    }
  }
}

export class InMemoryTenantControlStore implements TenantControlStore {
  private readonly tenants = new Map<string, TenantRecord>();
  private readonly memberships = new Map<string, TenantMembershipRecord>();

  insertTenant(record: TenantRecord): TenantRecord {
    this.tenants.set(record.tenant_id, { ...record });
    return { ...record };
  }

  updateTenantName(tenantId: string, displayName: string): TenantRecord {
    const existing = this.tenants.get(tenantId);
    if (!existing) {
      throw new TenantNotFoundError(tenantId);
    }
    const updated: TenantRecord = {
      ...existing,
      display_name: displayName,
      updated_at: new Date(),
    };
    this.tenants.set(tenantId, updated);
    return { ...updated };
  }

  updateTenantState(tenantId: string, state: TenantLifecycleState): TenantRecord {
    const existing = this.tenants.get(tenantId);
    if (!existing) {
      throw new TenantNotFoundError(tenantId);
    }
    const archivedAt = state === "archived" ? new Date() : null;
    const updated: TenantRecord = {
      ...existing,
      state,
      archived_at: archivedAt,
      updated_at: new Date(),
    };
    this.tenants.set(tenantId, updated);
    return { ...updated };
  }

  listTenants(): TenantRecord[] {
    return [...this.tenants.values()].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  }

  getTenant(tenantId: string): TenantRecord | null {
    const tenant = this.tenants.get(tenantId);
    return tenant ? { ...tenant } : null;
  }

  upsertMembership(record: TenantMembershipRecord): TenantMembershipRecord {
    const key = membershipCacheKey(record.tenant_id, record.user_id);
    const existing = this.memberships.get(key);
    const now = new Date();
    const updated: TenantMembershipRecord = existing
      ? {
          ...existing,
          role: record.role,
          assigned_by: record.assigned_by,
          updated_at: now,
        }
      : { ...record, assigned_at: now, updated_at: now };

    this.memberships.set(key, updated);
    return { ...updated };
  }

  getMembership(tenantId: string, userId: string): TenantMembershipRecord | null {
    const membership = this.memberships.get(membershipCacheKey(tenantId, userId));
    return membership ? { ...membership } : null;
  }

  listMemberships(tenantId: string): TenantMembershipRecord[] {
    return [...this.memberships.values()].filter((membership) => membership.tenant_id === tenantId);
  }
}

export function createTenant(
  service: MembershipService,
  input: CreateTenantInput,
  actor: ActorContext,
): TenantRecord {
  return service.createTenant(input, actor);
}

export function setTenantState(
  service: MembershipService,
  tenantId: string,
  nextState: TenantLifecycleState,
  actor: ActorContext,
): TenantRecord {
  return service.setTenantState(tenantId, nextState, actor);
}

export function assignTenantRole(
  service: MembershipService,
  input: AssignTenantRoleInput,
  actor: ActorContext,
): TenantMembershipRecord {
  return service.assignTenantRole(input, actor);
}
