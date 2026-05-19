create table if not exists cargorun.sync_systems (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  type text not null,
  provider text not null,
  status text not null default 'draft',
  settings jsonb not null default '{}',
  secrets_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.external_mappings (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  sync_system_id uuid not null references cargorun.sync_systems(id),
  entity_type text not null,
  entity_id uuid not null,
  external_id text not null,
  external_payload_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sync_system_id, entity_type, external_id)
);

create table if not exists cargorun.integration_jobs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  sync_system_id uuid references cargorun.sync_systems(id),
  direction text not null,
  operation text not null,
  status text not null default 'created',
  records_total int not null default 0,
  records_success int not null default 0,
  records_failed int not null default 0,
  error_summary text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.track_points (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id),
  source text not null,
  event_time timestamptz not null,
  received_at timestamptz not null default now(),
  lat numeric(10, 7) not null,
  lon numeric(10, 7) not null,
  speed numeric(8, 2),
  heading numeric(6, 2),
  quality text not null default 'unknown'
);

create index if not exists idx_track_points_org_vehicle_time
  on cargorun.track_points (organization_id, vehicle_id, event_time desc);

create table if not exists cargorun.incidents (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid references cargorun.orders(id),
  type text not null,
  severity text not null default 'medium',
  status text not null default 'open',
  description text not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  close_reason text
);
