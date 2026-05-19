alter table cargorun.sync_systems
  add column if not exists code text,
  add column if not exists transport text not null default 'api',
  add column if not exists base_url text,
  add column if not exists folder_path text,
  add column if not exists auth_type text not null default 'none';

update cargorun.sync_systems
set code = lower(regexp_replace(coalesce(code, name, id::text), '[^a-zA-Z0-9_]+', '_', 'g'))
where code is null;

create unique index if not exists idx_sync_systems_org_code
  on cargorun.sync_systems (organization_id, code);

alter table cargorun.external_mappings
  add column if not exists system_id uuid,
  add column if not exists internal_id uuid,
  add column if not exists last_synced_at timestamptz;

update cargorun.external_mappings
set system_id = sync_system_id
where system_id is null;

update cargorun.external_mappings
set internal_id = entity_id
where internal_id is null;

create unique index if not exists idx_external_mappings_system_entity_external
  on cargorun.external_mappings (organization_id, sync_system_id, entity_type, external_id);

create unique index if not exists idx_external_mappings_system_entity_internal
  on cargorun.external_mappings (organization_id, sync_system_id, entity_type, entity_id);

alter table cargorun.integration_jobs
  add column if not exists entity_type text,
  add column if not exists attempts int not null default 0,
  add column if not exists max_attempts int not null default 3,
  add column if not exists payload jsonb not null default '{}',
  add column if not exists result jsonb,
  add column if not exists errors jsonb not null default '[]',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists completed_at timestamptz;

create table if not exists cargorun.sync_logs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  sync_system_id uuid not null references cargorun.sync_systems(id),
  integration_job_id uuid references cargorun.integration_jobs(id) on delete set null,
  direction text not null,
  entity_type text not null,
  status text not null,
  external_id text,
  internal_id uuid,
  message text not null,
  error jsonb,
  payload jsonb,
  created_at timestamptz not null default now(),
  check (direction in ('import', 'export')),
  check (status in ('success', 'failed'))
);

create index if not exists idx_integration_jobs_org_system_status
  on cargorun.integration_jobs (organization_id, sync_system_id, status, created_at desc);

create index if not exists idx_integration_jobs_org_entity_status
  on cargorun.integration_jobs (organization_id, entity_type, status, created_at desc);

create index if not exists idx_sync_logs_org_task_created
  on cargorun.sync_logs (organization_id, integration_job_id, created_at desc);

create index if not exists idx_sync_logs_org_external
  on cargorun.sync_logs (organization_id, sync_system_id, entity_type, external_id);
