-- Phase 03-04 personal saved-search views with tenant and user isolation.
-- System default is tenant-scoped (user_id null) and personal default is tenant+user scoped.

begin;

create table if not exists search_saved_views (
  saved_view_id uuid primary key,
  tenant_id uuid not null references tenants(tenant_id) on delete cascade,
  user_id uuid,
  name text not null check (length(trim(name)) > 0),
  query text not null default '',
  filters jsonb not null default '{}'::jsonb,
  columns jsonb not null default '[]'::jsonb,
  sort jsonb not null default '[]'::jsonb,
  density text not null default 'compact' check (density in ('compact', 'comfortable')),
  time_range jsonb not null,
  is_system_default boolean not null default false,
  is_personal_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (is_system_default = true and user_id is null and is_personal_default = false)
    or (is_system_default = false)
  )
);

create unique index if not exists uq_search_saved_views_tenant_user_name
  on search_saved_views(tenant_id, user_id, lower(name));

create unique index if not exists uq_search_saved_views_system_default
  on search_saved_views(tenant_id)
  where is_system_default = true;

create unique index if not exists uq_search_saved_views_personal_default
  on search_saved_views(tenant_id, user_id)
  where is_personal_default = true and user_id is not null;

create index if not exists idx_search_saved_views_tenant_user
  on search_saved_views(tenant_id, user_id);

drop trigger if exists trg_search_saved_views_set_updated_at on search_saved_views;
create trigger trg_search_saved_views_set_updated_at
before update on search_saved_views
for each row
execute function set_updated_at_timestamp();

commit;
