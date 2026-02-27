-- Phase 05-01 case workflow foundation with deterministic status transitions,
-- optimistic concurrency support, and append-only timeline evidence.

begin;

do $$
begin
  create type case_status as enum (
    'open',
    'investigating',
    'waiting_external',
    'escalated',
    'closed'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type case_timeline_event_type as enum (
    'case_created',
    'case_assigned',
    'case_status_changed',
    'case_note_added',
    'case_escalated'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists cases (
  tenant_id uuid not null references tenants(tenant_id) on delete cascade,
  case_id uuid not null,
  status case_status not null default 'open',
  owner_user_id uuid,
  title text not null default '',
  version integer not null default 1 check (version > 0),
  last_escalation_reason text,
  last_escalation_target_severity text,
  last_escalation_destination_owner text,
  last_escalation_destination_tier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, case_id),
  check (
    (
      last_escalation_reason is null
      and last_escalation_target_severity is null
      and last_escalation_destination_owner is null
      and last_escalation_destination_tier is null
    )
    or (
      last_escalation_reason is not null and length(trim(last_escalation_reason)) > 0
      and last_escalation_target_severity is not null and length(trim(last_escalation_target_severity)) > 0
      and last_escalation_destination_owner is not null and length(trim(last_escalation_destination_owner)) > 0
      and last_escalation_destination_tier is not null and length(trim(last_escalation_destination_tier)) > 0
    )
  )
);

create table if not exists case_timeline_events (
  tenant_id uuid not null,
  case_id uuid not null,
  event_id uuid not null,
  sequence_no integer not null check (sequence_no > 0),
  event_type case_timeline_event_type not null,
  actor_user_id uuid not null,
  occurred_at timestamptz not null default now(),
  status_from case_status,
  status_to case_status,
  assigned_to_user_id uuid,
  note_body text,
  escalation_reason text,
  escalation_target_severity text,
  escalation_destination_owner text,
  escalation_destination_tier text,
  metadata jsonb not null default '{}'::jsonb,
  primary key (tenant_id, case_id, event_id),
  unique (tenant_id, case_id, sequence_no),
  foreign key (tenant_id, case_id) references cases(tenant_id, case_id) on delete cascade,
  check (
    event_type <> 'case_note_added'
    or (note_body is not null and length(trim(note_body)) > 0)
  ),
  check (
    event_type <> 'case_assigned'
    or assigned_to_user_id is not null
  ),
  check (
    event_type <> 'case_status_changed'
    or (
      status_from is not null
      and status_to is not null
      and status_from <> status_to
    )
  ),
  check (
    event_type <> 'case_escalated'
    or (
      escalation_reason is not null and length(trim(escalation_reason)) > 0
      and escalation_target_severity is not null and length(trim(escalation_target_severity)) > 0
      and escalation_destination_owner is not null and length(trim(escalation_destination_owner)) > 0
      and escalation_destination_tier is not null and length(trim(escalation_destination_tier)) > 0
    )
  )
);

create index if not exists idx_cases_tenant_status
  on cases (tenant_id, status, updated_at desc);

create index if not exists idx_case_timeline_tenant_case_occurred
  on case_timeline_events (tenant_id, case_id, occurred_at asc);

create or replace function deny_case_timeline_update_delete()
returns trigger as $$
begin
  raise exception 'case_timeline_events are append-only';
end;
$$ language plpgsql;

drop trigger if exists trg_case_timeline_append_only_update on case_timeline_events;
create trigger trg_case_timeline_append_only_update
before update on case_timeline_events
for each row
execute function deny_case_timeline_update_delete();

drop trigger if exists trg_case_timeline_append_only_delete on case_timeline_events;
create trigger trg_case_timeline_append_only_delete
before delete on case_timeline_events
for each row
execute function deny_case_timeline_update_delete();

drop trigger if exists trg_cases_set_updated_at on cases;
create trigger trg_cases_set_updated_at
before update on cases
for each row
execute function set_updated_at_timestamp();

commit;
