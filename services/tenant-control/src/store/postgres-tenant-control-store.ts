import {
  TenantControlStore,
  TenantNotFoundError,
} from "../membership-service";
import {
  TenantLifecycleState,
  TenantMembershipRecord,
  TenantRecord,
} from "../../../../packages/tenancy-model/src/tenant";

interface PostgresErrorLike {
  code?: string;
  constraint?: string;
  message: string;
}

export interface PostgresTenantControlQueryResult<Row extends Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
}

export interface PostgresTenantControlDatabase {
  query<Row extends Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): PostgresTenantControlQueryResult<Row>;
}

interface TenantRow {
  tenant_id: string;
  display_name: string;
  state: TenantLifecycleState;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
}

interface MembershipRow {
  tenant_id: string;
  user_id: string;
  role: TenantMembershipRecord["role"];
  assigned_by: string;
  assigned_at: Date | string;
  updated_at: Date | string;
}

export class TenantControlStorePersistenceError extends Error {
  readonly code = "TENANT_CONTROL_STORE_PERSISTENCE_ERROR";

  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "TenantControlStorePersistenceError";
  }
}

export class TenantIdImmutableError extends Error {
  readonly code = "TENANT_ID_IMMUTABLE";

  constructor() {
    super("tenant_id is immutable");
    this.name = "TenantIdImmutableError";
  }
}

const SQL = {
  insertTenant:
    "insert into tenants (tenant_id, display_name, state, created_by) values ($1, $2, $3, $4) returning *",
  updateTenantName: "update tenants set display_name = $2 where tenant_id = $1 returning *",
  updateTenantState:
    "update tenants set state = $2, archived_at = $3 where tenant_id = $1 returning *",
  listTenants: "select * from tenants order by created_at asc",
  getTenant: "select * from tenants where tenant_id = $1",
  upsertMembership:
    "insert into tenant_memberships (tenant_id, user_id, role, assigned_by) values ($1, $2, $3, $4) " +
    "on conflict (tenant_id, user_id) do update set role = excluded.role, assigned_by = excluded.assigned_by, updated_at = now() " +
    "returning *",
  getMembership: "select * from tenant_memberships where tenant_id = $1 and user_id = $2",
  listMemberships:
    "select * from tenant_memberships where tenant_id = $1 order by assigned_at asc, user_id asc",
} as const;

function asDate(value: Date | string | null): Date | null {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return value;
  }
  return new Date(value);
}

function mapTenantRow(row: TenantRow): TenantRecord {
  return {
    tenant_id: row.tenant_id,
    display_name: row.display_name,
    state: row.state,
    created_by: row.created_by,
    created_at: asDate(row.created_at) ?? new Date(0),
    updated_at: asDate(row.updated_at) ?? new Date(0),
    archived_at: asDate(row.archived_at),
  };
}

function mapMembershipRow(row: MembershipRow): TenantMembershipRecord {
  return {
    tenant_id: row.tenant_id,
    user_id: row.user_id,
    role: row.role,
    assigned_by: row.assigned_by,
    assigned_at: asDate(row.assigned_at) ?? new Date(0),
    updated_at: asDate(row.updated_at) ?? new Date(0),
  };
}

function toPostgresError(error: unknown): PostgresErrorLike | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const candidate = error as Partial<PostgresErrorLike>;
  if (typeof candidate.message !== "string") {
    return null;
  }

  return {
    code: candidate.code,
    constraint: candidate.constraint,
    message: candidate.message,
  };
}

function remapPersistenceError(error: unknown): never {
  const pgError = toPostgresError(error);
  if (!pgError) {
    throw new TenantControlStorePersistenceError(
      "tenant control store operation failed with an unknown error",
      error,
    );
  }

  if (pgError.message.includes("tenant_id is immutable")) {
    throw new TenantIdImmutableError();
  }

  if (pgError.code === "23503") {
    throw new TenantControlStorePersistenceError(
      "tenant membership references a tenant that does not exist",
      error,
    );
  }

  if (pgError.code === "23514") {
    throw new TenantControlStorePersistenceError(
      `tenant control schema constraint violated (${pgError.constraint ?? "unknown constraint"})`,
      error,
    );
  }

  if (pgError.code === "22P02") {
    throw new TenantControlStorePersistenceError(
      "invalid tenant control identifier format",
      error,
    );
  }

  throw new TenantControlStorePersistenceError(pgError.message, error);
}

function requiredRow<Row extends Record<string, unknown>>(
  result: PostgresTenantControlQueryResult<Row>,
): Row {
  const first = result.rows[0];
  if (!first) {
    throw new TenantControlStorePersistenceError("query did not return the expected row");
  }
  return first;
}

export class PostgresTenantControlStore implements TenantControlStore {
  constructor(private readonly db: PostgresTenantControlDatabase) {}

  insertTenant(record: TenantRecord): TenantRecord {
    try {
      const result = this.db.query<TenantRow>(SQL.insertTenant, [
        record.tenant_id,
        record.display_name,
        record.state,
        record.created_by,
      ]);
      return mapTenantRow(requiredRow(result));
    } catch (error) {
      remapPersistenceError(error);
    }
  }

  updateTenantName(tenantId: string, displayName: string): TenantRecord {
    try {
      const result = this.db.query<TenantRow>(SQL.updateTenantName, [tenantId, displayName]);
      const row = result.rows[0];
      if (!row) {
        throw new TenantNotFoundError(tenantId);
      }
      return mapTenantRow(row);
    } catch (error) {
      if (error instanceof TenantNotFoundError) {
        throw error;
      }
      remapPersistenceError(error);
    }
  }

  updateTenantState(tenantId: string, state: TenantLifecycleState): TenantRecord {
    const archivedAt = state === "archived" ? new Date() : null;

    try {
      const result = this.db.query<TenantRow>(SQL.updateTenantState, [tenantId, state, archivedAt]);
      const row = result.rows[0];
      if (!row) {
        throw new TenantNotFoundError(tenantId);
      }
      return mapTenantRow(row);
    } catch (error) {
      if (error instanceof TenantNotFoundError) {
        throw error;
      }
      remapPersistenceError(error);
    }
  }

  listTenants(): TenantRecord[] {
    try {
      const result = this.db.query<TenantRow>(SQL.listTenants);
      return result.rows.map(mapTenantRow);
    } catch (error) {
      remapPersistenceError(error);
    }
  }

  getTenant(tenantId: string): TenantRecord | null {
    try {
      const result = this.db.query<TenantRow>(SQL.getTenant, [tenantId]);
      const row = result.rows[0];
      return row ? mapTenantRow(row) : null;
    } catch (error) {
      remapPersistenceError(error);
    }
  }

  upsertMembership(record: TenantMembershipRecord): TenantMembershipRecord {
    try {
      const result = this.db.query<MembershipRow>(SQL.upsertMembership, [
        record.tenant_id,
        record.user_id,
        record.role,
        record.assigned_by,
      ]);
      return mapMembershipRow(requiredRow(result));
    } catch (error) {
      remapPersistenceError(error);
    }
  }

  getMembership(tenantId: string, userId: string): TenantMembershipRecord | null {
    try {
      const result = this.db.query<MembershipRow>(SQL.getMembership, [tenantId, userId]);
      const row = result.rows[0];
      return row ? mapMembershipRow(row) : null;
    } catch (error) {
      remapPersistenceError(error);
    }
  }

  listMemberships(tenantId: string): TenantMembershipRecord[] {
    try {
      const result = this.db.query<MembershipRow>(SQL.listMemberships, [tenantId]);
      return result.rows.map(mapMembershipRow);
    } catch (error) {
      remapPersistenceError(error);
    }
  }
}

