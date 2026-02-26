-- Phase 02-01 tenant-scoped source onboarding with readiness gates.
-- Source enablement is forward-only and starts from enabled_from (no automatic backfill).

begin;

create table if not exists ingest_source_onboarding (
  tenant_id uuid not null references tenants(tenant_id) on delete cascade,
  source_type text not null check (source_type in ('syslog', 'windows_event', 'cloud_audit', 'edr')),
  source_id text not null check (length(trim(source_id)) > 0),
  readiness_window_minutes integer not null default 15 check (readiness_window_minutes = 15),
  sample_events integer not null default 0 check (sample_events >= 0),
  parse_success_rate numeric(6,5) not null default 0 check (parse_success_rate >= 0 and parse_success_rate <= 1),
  schema_conformance_rate numeric(6,5) not null default 0 check (schema_conformance_rate >= 0 and schema_conformance_rate <= 1),
  transport_delivery_rate numeric(6,5) not null default 0 check (transport_delivery_rate >= 0 and transport_delivery_rate <= 1),
  enabled boolean not null default false,
  enabled_from timestamptz,
  -- onboarding is forward-only: no backfill timestamp may be stored at enable-time
  backfill_requested boolean not null default false check (backfill_requested = false),
  measured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, source_type, source_id),
  check ((enabled = false and enabled_from is null) or (enabled = true and enabled_from is not null))
);

create index if not exists idx_ingest_source_onboarding_tenant_enabled
  on ingest_source_onboarding(tenant_id, enabled);

create index if not exists idx_ingest_source_onboarding_source_type
  on ingest_source_onboarding(source_type);

drop trigger if exists trg_ingest_source_onboarding_set_updated_at on ingest_source_onboarding;
create trigger trg_ingest_source_onboarding_set_updated_at
before update on ingest_source_onboarding
for each row
execute function set_updated_at_timestamp();

commit;
