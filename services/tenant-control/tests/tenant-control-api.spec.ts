import { describe, expect, it } from "vitest";

import {
  createMembershipService,
  createTenantControlServer,
  TenantControlHttpRequest,
} from "../src/server";
import { registerTenantControlRoutes } from "../src/routes/tenants";
import { PostgresTenantControlDatabase } from "../src/store/postgres-tenant-control-store";

type TenantLifecycleState = "active" | "suspended" | "archived";
type BuiltInRole = "platform_admin" | "tenant_admin" | "analyst" | "auditor";

interface TenantRow {
  tenant_id: string;
  display_name: string;
  state: TenantLifecycleState;
  created_by: string;
  created_at: Date;
  updated_at: Date;
  archived_at: Date | null;
}

interface MembershipRow {
  tenant_id: string;
  user_id: string;
  role: BuiltInRole;
  assigned_by: string;
  assigned_at: Date;
  updated_at: Date;
}

interface QueryResult<Row extends Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
}

class DeterministicPostgresHarness implements PostgresTenantControlDatabase {
  private readonly tenants = new Map<string, TenantRow>();
  private readonly memberships = new Map<string, MembershipRow>();

  query<Row extends Record<string, unknown>>(
    sql: string,
    params: readonly unknown[] = [],
  ): QueryResult<Row> {
    const normalized = sql.trim().toLowerCase().replace(/\s+/g, " ");

    if (normalized.startsWith("insert into tenants")) {
      return this.insertTenant<Row>(params);
    }
    if (normalized.startsWith("update tenants set display_name")) {
      return this.updateTenantName<Row>(params);
    }
    if (normalized.startsWith("update tenants set state")) {
      return this.updateTenantState<Row>(params);
    }
    if (normalized.startsWith("select * from tenants where tenant_id =")) {
      return this.getTenant<Row>(params);
    }
    if (normalized.startsWith("select * from tenants order by created_at asc")) {
      return this.listTenants<Row>();
    }
    if (normalized.startsWith("insert into tenant_memberships")) {
      return this.upsertMembership<Row>(params);
    }
    if (
      normalized.startsWith("select * from tenant_memberships where tenant_id = $1 and user_id = $2")
    ) {
      return this.getMembership<Row>(params);
    }
    if (normalized.startsWith("select * from tenant_memberships where tenant_id = $1")) {
      return this.listMemberships<Row>(params);
    }

    throw new Error(`Unsupported SQL in test harness: ${sql}`);
  }

  listMembershipRows(tenantId: string): MembershipRow[] {
    return [...this.memberships.values()]
      .filter((membership) => membership.tenant_id === tenantId)
      .map((membership) => ({ ...membership }))
      .sort((left, right) => left.user_id.localeCompare(right.user_id));
  }

  private insertTenant<Row extends Record<string, unknown>>(params: readonly unknown[]): QueryResult<Row> {
    const [tenantId, displayName, state, createdBy] = params;
    this.assertUuidLike(tenantId, "tenant_id");
    this.assertNonEmptyString(displayName, "display_name");
    this.assertTenantState(state);
    this.assertUuidLike(createdBy, "created_by");

    const now = new Date();
    const row: TenantRow = {
      tenant_id: tenantId as string,
      display_name: (displayName as string).trim(),
      state: state as TenantLifecycleState,
      created_by: createdBy as string,
      created_at: now,
      updated_at: now,
      archived_at: null,
    };

    this.tenants.set(row.tenant_id, row);
    return this.wrap<Row>([{ ...row }]);
  }

  private updateTenantName<Row extends Record<string, unknown>>(params: readonly unknown[]): QueryResult<Row> {
    const [tenantId, displayName] = params;
    this.assertUuidLike(tenantId, "tenant_id");
    this.assertNonEmptyString(displayName, "display_name");

    const existing = this.tenants.get(tenantId as string);
    if (!existing) {
      return this.wrap<Row>([]);
    }

    const updated: TenantRow = {
      ...existing,
      display_name: (displayName as string).trim(),
      updated_at: new Date(),
    };
    this.tenants.set(updated.tenant_id, updated);
    return this.wrap<Row>([{ ...updated }]);
  }

  private updateTenantState<Row extends Record<string, unknown>>(
    params: readonly unknown[],
  ): QueryResult<Row> {
    const [tenantId, state, archivedAt] = params;
    this.assertUuidLike(tenantId, "tenant_id");
    this.assertTenantState(state);

    const existing = this.tenants.get(tenantId as string);
    if (!existing) {
      return this.wrap<Row>([]);
    }

    const updated: TenantRow = {
      ...existing,
      state: state as TenantLifecycleState,
      archived_at: (archivedAt as Date | null) ?? null,
      updated_at: new Date(),
    };

    this.tenants.set(updated.tenant_id, updated);
    return this.wrap<Row>([{ ...updated }]);
  }

  private listTenants<Row extends Record<string, unknown>>(): QueryResult<Row> {
    const rows = [...this.tenants.values()]
      .map((tenant) => ({ ...tenant }))
      .sort((left, right) => left.created_at.getTime() - right.created_at.getTime());
    return this.wrap<Row>(rows);
  }

  private getTenant<Row extends Record<string, unknown>>(params: readonly unknown[]): QueryResult<Row> {
    const [tenantId] = params;
    this.assertUuidLike(tenantId, "tenant_id");

    const tenant = this.tenants.get(tenantId as string);
    return this.wrap<Row>(tenant ? [{ ...tenant }] : []);
  }

  private upsertMembership<Row extends Record<string, unknown>>(
    params: readonly unknown[],
  ): QueryResult<Row> {
    const [tenantId, userId, role, assignedBy] = params;
    this.assertUuidLike(tenantId, "tenant_id");
    this.assertUuidLike(userId, "user_id");
    this.assertRole(role);
    this.assertUuidLike(assignedBy, "assigned_by");

    const tenant = this.tenants.get(tenantId as string);
    if (!tenant) {
      throw this.pgError("23503", "tenant_memberships_tenant_id_fkey", "missing tenant reference");
    }

    const key = `${tenantId}:${userId}`;
    const existing = this.memberships.get(key);
    const now = new Date();
    const updated: MembershipRow = existing
      ? {
          ...existing,
          role: role as BuiltInRole,
          assigned_by: assignedBy as string,
          updated_at: now,
        }
      : {
          tenant_id: tenantId as string,
          user_id: userId as string,
          role: role as BuiltInRole,
          assigned_by: assignedBy as string,
          assigned_at: now,
          updated_at: now,
        };

    this.memberships.set(key, updated);
    return this.wrap<Row>([{ ...updated }]);
  }

  private getMembership<Row extends Record<string, unknown>>(
    params: readonly unknown[],
  ): QueryResult<Row> {
    const [tenantId, userId] = params;
    this.assertUuidLike(tenantId, "tenant_id");
    this.assertUuidLike(userId, "user_id");

    const membership = this.memberships.get(`${tenantId}:${userId}`);
    return this.wrap<Row>(membership ? [{ ...membership }] : []);
  }

  private listMemberships<Row extends Record<string, unknown>>(
    params: readonly unknown[],
  ): QueryResult<Row> {
    const [tenantId] = params;
    this.assertUuidLike(tenantId, "tenant_id");

    const memberships = this.listMembershipRows(tenantId as string);
    return this.wrap<Row>(memberships);
  }

  private assertUuidLike(value: unknown, fieldName: string): void {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw this.pgError("22P02", fieldName, `invalid ${fieldName}`);
    }
  }

  private assertNonEmptyString(value: unknown, fieldName: string): void {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw this.pgError("23514", fieldName, `invalid ${fieldName}`);
    }
  }

  private assertTenantState(value: unknown): void {
    if (value === "active" || value === "suspended" || value === "archived") {
      return;
    }
    throw this.pgError("23514", "tenants_state_check", "invalid tenant state");
  }

  private assertRole(value: unknown): void {
    if (
      value === "platform_admin" ||
      value === "tenant_admin" ||
      value === "analyst" ||
      value === "auditor"
    ) {
      return;
    }
    throw this.pgError("23514", "tenant_memberships_role_check", "invalid membership role");
  }

  private wrap<Row extends Record<string, unknown>>(rows: Array<Record<string, unknown>>): QueryResult<Row> {
    return {
      rows: rows as Row[],
      rowCount: rows.length,
    };
  }

  private pgError(code: string, constraint: string, message: string): Error & { code: string; constraint: string } {
    const error = new Error(message) as Error & { code: string; constraint: string };
    error.code = code;
    error.constraint = constraint;
    return error;
  }
}

const PLATFORM_ADMIN = {
  userId: "11111111-1111-1111-1111-111111111111",
  role: "platform_admin" as const,
  tenantId: null,
};

function assertResponse<T>(response: unknown, expectedStatus: number): { status: number; body: T } {
  const candidate = response as { status: number; body?: T; error?: { code: string; message: string } };
  expect(candidate.status).toBe(expectedStatus);
  if ("error" in candidate && candidate.error) {
    throw new Error(`Expected success response, got ${candidate.error.code}: ${candidate.error.message}`);
  }
  return { status: candidate.status, body: candidate.body as T };
}

function createRequest(
  method: TenantControlHttpRequest["method"],
  path: string,
  body?: Record<string, unknown>,
): TenantControlHttpRequest {
  return {
    method,
    path,
    actor: PLATFORM_ADMIN,
    body,
  };
}

describe("tenant-control runtime API", () => {
  it("supports create, rename, suspend, archive, and list through control-plane server routes", () => {
    const database = new DeterministicPostgresHarness();
    const server = createTenantControlServer({ database });

    const createResponse = assertResponse<{ tenant: TenantRow }>(
      server.handle(
        createRequest("POST", "/tenants", {
          displayName: "Acme Security",
        }),
      ),
      201,
    );

    const tenantId = createResponse.body.tenant.tenant_id;

    const renameResponse = assertResponse<{ tenant: TenantRow }>(
      server.handle(
        createRequest("PATCH", `/tenants/${tenantId}`, {
          displayName: "Acme MDR",
        }),
      ),
      200,
    );
    expect(renameResponse.body.tenant.display_name).toBe("Acme MDR");

    const suspendResponse = assertResponse<{ tenant: TenantRow }>(
      server.handle(createRequest("POST", `/tenants/${tenantId}/suspend`)),
      200,
    );
    expect(suspendResponse.body.tenant.state).toBe("suspended");

    const archiveResponse = assertResponse<{ tenant: TenantRow }>(
      server.handle(createRequest("POST", `/tenants/${tenantId}/archive`)),
      200,
    );
    expect(archiveResponse.body.tenant.state).toBe("archived");

    const listed = assertResponse<{ tenants: TenantRow[] }>(
      server.handle(createRequest("GET", "/tenants")),
      200,
    );
    expect(listed.body.tenants).toHaveLength(1);
    expect(listed.body.tenants[0]?.tenant_id).toBe(tenantId);
    expect(listed.body.tenants[0]?.display_name).toBe("Acme MDR");
    expect(listed.body.tenants[0]?.state).toBe("archived");
  });

  it("retains durable tenant records across server bootstrap using shared postgres store", () => {
    const database = new DeterministicPostgresHarness();
    const firstServer = createTenantControlServer({ database });

    const created = assertResponse<{ tenant: TenantRow }>(
      firstServer.handle(
        createRequest("POST", "/tenants", {
          displayName: "Persistent Org",
        }),
      ),
      201,
    );

    const tenantId = created.body.tenant.tenant_id;
    assertResponse<{ tenant: TenantRow }>(
      firstServer.handle(createRequest("POST", `/tenants/${tenantId}/suspend`)),
      200,
    );

    const secondServer = createTenantControlServer({ database });
    const listed = assertResponse<{ tenants: TenantRow[] }>(
      secondServer.handle(createRequest("GET", "/tenants")),
      200,
    );

    expect(listed.body.tenants).toHaveLength(1);
    expect(listed.body.tenants[0]?.tenant_id).toBe(tenantId);
    expect(listed.body.tenants[0]?.state).toBe("suspended");
  });

  it("enforces one role per tenant and invalidates cached entitlements immediately after update", () => {
    const database = new DeterministicPostgresHarness();
    const service = createMembershipService(database);
    const routes = registerTenantControlRoutes(service);

    const created = assertResponse<{ tenant: TenantRow }>(
      routes.createTenant({
        actor: PLATFORM_ADMIN,
        body: {
          displayName: "Role Org",
        },
      }),
      201,
    );
    const tenantId = created.body.tenant.tenant_id;
    const userId = "22222222-2222-2222-2222-222222222222";

    assertResponse<{ membership: MembershipRow }>(
      routes.assignTenantRole({
        actor: PLATFORM_ADMIN,
        tenantId,
        body: {
          userId,
          role: "analyst",
        },
      }),
      200,
    );

    const initialSnapshot = service.resolveEntitlements(tenantId, userId);
    expect(initialSnapshot.value?.role).toBe("analyst");
    expect(initialSnapshot.cacheVersion).toBe(1);

    assertResponse<{ membership: MembershipRow }>(
      routes.updateTenantRole({
        actor: PLATFORM_ADMIN,
        tenantId,
        userId,
        body: {
          role: "auditor",
        },
      }),
      200,
    );

    const updatedSnapshot = service.resolveEntitlements(tenantId, userId);
    expect(updatedSnapshot.value?.role).toBe("auditor");
    expect(updatedSnapshot.cacheVersion).toBe(2);

    const persistedMemberships = database.listMembershipRows(tenantId);
    expect(persistedMemberships).toHaveLength(1);
    expect(persistedMemberships[0]?.role).toBe("auditor");
  });
});

