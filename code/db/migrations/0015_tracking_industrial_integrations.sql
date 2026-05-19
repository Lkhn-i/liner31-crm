create table if not exists cargorun.monitoring_provider_connections (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  provider text not null,
  name text not null,
  base_url text,
  username text,
  credentials_ref text,
  status text not null default 'draft',
  last_checked_at timestamptz,
  last_successful_pull_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, name),
  check (status in ('draft', 'active', 'error', 'disabled'))
);

alter table cargorun.trackers
  add column if not exists provider_connection_id uuid references cargorun.monitoring_provider_connections(id),
  add column if not exists last_provider_pull_at timestamptz;

alter table cargorun.telemetry_points
  add column if not exists sensors jsonb;

alter table cargorun.egts_relay_frames
  add column if not exists telemetry_point_id uuid references cargorun.telemetry_points(id);

create table if not exists cargorun.tracker_sensors (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  tracker_id uuid not null references cargorun.trackers(id),
  provider text not null,
  external_id text not null,
  name text not null,
  type text not null default 'custom',
  unit text,
  status text not null default 'active',
  last_value jsonb,
  last_captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, tracker_id, provider, external_id),
  check (status in ('active', 'disabled'))
);

create table if not exists cargorun.tracker_logs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  tracker_id uuid references cargorun.trackers(id) on delete set null,
  provider_connection_id uuid references cargorun.monitoring_provider_connections(id) on delete set null,
  vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  type text not null,
  status text not null,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (status in ('success', 'warning', 'error'))
);

create index if not exists idx_monitoring_provider_connections_org_provider
  on cargorun.monitoring_provider_connections (organization_id, provider, status);

create index if not exists idx_trackers_org_provider_connection
  on cargorun.trackers (organization_id, provider_connection_id);

create index if not exists idx_tracker_sensors_tracker
  on cargorun.tracker_sensors (organization_id, tracker_id, status);

create index if not exists idx_tracker_logs_tracker_created
  on cargorun.tracker_logs (organization_id, tracker_id, created_at desc);

create index if not exists idx_tracker_logs_provider_connection_created
  on cargorun.tracker_logs (organization_id, provider_connection_id, created_at desc);
