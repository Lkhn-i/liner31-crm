create table if not exists cargorun.trackers (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  external_id text not null,
  provider text not null,
  label text not null,
  status text not null default 'active',
  vehicle_id uuid references cargorun.vehicles(id),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, external_id)
);

create table if not exists cargorun.telemetry_raw_records (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  source text not null,
  provider text,
  tracker_id uuid references cargorun.trackers(id),
  external_tracker_id text,
  vehicle_id uuid references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id),
  device_id text,
  dedupe_key text not null,
  payload jsonb not null default '{}',
  status text not null,
  error_code text,
  error_message text,
  received_at timestamptz not null default now()
);

create table if not exists cargorun.telemetry_points (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  raw_id uuid not null references cargorun.telemetry_raw_records(id),
  source text not null,
  provider text,
  tracker_id uuid references cargorun.trackers(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id),
  driver_user_id uuid references cargorun.users(id),
  device_id text,
  lat numeric(10, 7) not null,
  lon numeric(10, 7) not null,
  speed_kmh numeric(8, 2),
  heading numeric(6, 2),
  accuracy_m numeric(8, 2),
  captured_at timestamptz not null,
  received_at timestamptz not null default now()
);

create table if not exists cargorun.tracking_diagnostics (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  type text not null,
  severity text not null,
  source text,
  vehicle_id uuid references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id),
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists cargorun.egts_relay_frames (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  status text not null,
  payload jsonb not null default '{}',
  received_at timestamptz not null default now()
);

create unique index if not exists idx_telemetry_points_org_dedupe
  on cargorun.telemetry_raw_records (organization_id, dedupe_key)
  where status = 'accepted';

create index if not exists idx_telemetry_points_vehicle_time
  on cargorun.telemetry_points (organization_id, vehicle_id, captured_at desc);

create index if not exists idx_telemetry_points_order_time
  on cargorun.telemetry_points (organization_id, order_id, captured_at desc);

create index if not exists idx_tracking_diagnostics_org_created
  on cargorun.tracking_diagnostics (organization_id, created_at desc);
