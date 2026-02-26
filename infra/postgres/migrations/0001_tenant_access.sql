-- Phase 01-01 tenant and membership foundations.
-- Immutable tenant_id with editable display name and lifecycle states.

begin;

create table if not exists tenants (
  tenant_id uuid primary key,
  display_name text not null check (length(trim(display_name)) > 0),
  state text not null default 'active' check (state in ('active','suspended','archived')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists tenant_memberships (
  tenant_id uuid not null references tenants(tenant_id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('platform_admin','tenant_admin','analyst','auditor')),
  assigned_by uuid not null,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create index if not exists idx_tenants_state on tenants(state);
create index if not exists idx_tenant_memberships_user on tenant_memberships(user_id);
create index if not exists idx_tenant_memberships_role on tenant_memberships(role);

create or replace function set_updated_at_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function prevent_tenant_id_mutation()
returns trigger
language plpgsql
as $$
begin
  if new.tenant_id <> old.tenant_id then
    raise exception 'tenant_id is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tenants_set_updated_at on tenants;
create trigger trg_tenants_set_updated_at
before update on tenants
for each row
execute function set_updated_at_timestamp();

drop trigger if exists trg_tenant_memberships_set_updated_at on tenant_memberships;
create trigger trg_tenant_memberships_set_updated_at
before update on tenant_memberships
for each row
execute function set_updated_at_timestamp();

drop trigger if exists trg_tenants_prevent_id_change on tenants;
create trigger trg_tenants_prevent_id_change
before update on tenants
for each row
execute function prevent_tenant_id_mutation();

-- Service-side write guard helper for suspended/archive semantics.
create or replace function tenant_allows_write(target_state text)
returns boolean
language sql
immutable
as $$
  select target_state = 'active';
$$;

commit;
