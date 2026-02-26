import { describe, expect, it } from "vitest";

import { CustomRoleNotSupportedError } from "../../../packages/authz-core/src/role-matrix";
import { TenantStateError } from "../../../packages/tenancy-model/src/tenant";
import {
  ActorContext,
  InMemoryTenantControlStore,
  InvalidTenantTransitionError,
  MembershipService,
} from "../src/membership-service";

function platformAdminActor(): ActorContext {
  return {
    userId: "user-platform-admin",
    role: "platform_admin",
    tenantId: null,
  };
}

describe("MembershipService", () => {
  it("supports tenant create/manage flows with immutable tenant_id", () => {
    const store = new InMemoryTenantControlStore();
    const service = new MembershipService(store);
    const actor = platformAdminActor();

    const created = service.createTenant({ displayName: "Acme Corp" }, actor);
    const tenantId = created.tenant_id;

    const renamed = service.renameTenant(tenantId, "Acme Security", actor);
    expect(renamed.tenant_id).toBe(tenantId);
    expect(renamed.display_name).toBe("Acme Security");

    const listed = service.listTenants(actor);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.tenant_id).toBe(tenantId);

    const suspended = service.setTenantState(tenantId, "suspended", actor);
    expect(suspended.state).toBe("suspended");

    const archived = service.setTenantState(tenantId, "archived", actor);
    expect(archived.state).toBe("archived");

    expect(() => service.setTenantState(tenantId, "active", actor)).toThrow(
      InvalidTenantTransitionError,
    );
  });

  it("enforces one role per tenant by updating existing memberships", () => {
    const store = new InMemoryTenantControlStore();
    const service = new MembershipService(store);
    const actor = platformAdminActor();

    const tenant = service.createTenant({ displayName: "Contoso" }, actor);
    service.assignTenantRole(
      {
        tenantId: tenant.tenant_id,
        userId: "analyst-1",
        role: "analyst",
      },
      actor,
    );

    const updatedMembership = service.assignTenantRole(
      {
        tenantId: tenant.tenant_id,
        userId: "analyst-1",
        role: "auditor",
      },
      actor,
    );

    const memberships = store.listMemberships(tenant.tenant_id);
    expect(memberships).toHaveLength(1);
    expect(updatedMembership.role).toBe("auditor");
    expect(memberships[0]?.role).toBe("auditor");
  });

  it("invalidates cached entitlements immediately after role updates", () => {
    const store = new InMemoryTenantControlStore();
    const service = new MembershipService(store);
    const actor = platformAdminActor();

    const tenant = service.createTenant({ displayName: "Fabrikam" }, actor);
    const membershipUserId = "fabrikam-user";
    service.assignTenantRole(
      {
        tenantId: tenant.tenant_id,
        userId: membershipUserId,
        role: "analyst",
      },
      actor,
    );

    const initial = service.resolveEntitlements(tenant.tenant_id, membershipUserId);
    expect(initial.value?.role).toBe("analyst");
    expect(initial.cacheVersion).toBe(1);

    const cached = service.resolveEntitlements(tenant.tenant_id, membershipUserId);
    expect(cached.value?.role).toBe("analyst");
    expect(cached.cacheVersion).toBe(1);

    service.assignTenantRole(
      {
        tenantId: tenant.tenant_id,
        userId: membershipUserId,
        role: "auditor",
      },
      actor,
    );

    const afterRoleChange = service.resolveEntitlements(tenant.tenant_id, membershipUserId);
    expect(afterRoleChange.value?.role).toBe("auditor");
    expect(afterRoleChange.cacheVersion).toBe(2);
  });

  it("rejects writes for suspended tenants with deterministic errors", () => {
    const store = new InMemoryTenantControlStore();
    const service = new MembershipService(store);
    const actor = platformAdminActor();

    const tenant = service.createTenant({ displayName: "Read-Only Org" }, actor);
    service.setTenantState(tenant.tenant_id, "suspended", actor);

    expect(() =>
      service.assignTenantRole(
        {
          tenantId: tenant.tenant_id,
          userId: "new-user",
          role: "analyst",
        },
        actor,
      ),
    ).toThrow(TenantStateError);

    expect(() =>
      service.assignTenantRole(
        {
          tenantId: tenant.tenant_id,
          userId: "new-user",
          role: "analyst",
        },
        actor,
      ),
    ).toThrow(/cannot accept write operations/);
  });

  it("denies custom role assignment paths in v1", () => {
    const store = new InMemoryTenantControlStore();
    const service = new MembershipService(store);
    const actor = platformAdminActor();

    const tenant = service.createTenant({ displayName: "No Custom Roles Org" }, actor);

    expect(() =>
      service.assignTenantRole(
        {
          tenantId: tenant.tenant_id,
          userId: "user-1",
          role: "custom_threat_hunter",
        },
        actor,
      ),
    ).toThrow(CustomRoleNotSupportedError);
  });
});
