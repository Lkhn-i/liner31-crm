create table if not exists cargorun.execution_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  vehicle_id uuid references cargorun.vehicles(id),
  order_point_id uuid references cargorun.order_points(id),
  telemetry_point_id uuid references cargorun.telemetry_points(id),
  type text not null,
  message text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists cargorun.execution_incidents (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  vehicle_id uuid references cargorun.vehicles(id),
  type text not null,
  severity text not null,
  status text not null default 'open',
  description text not null,
  source_telemetry_point_id uuid references cargorun.telemetry_points(id),
  details jsonb not null default '{}',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by_user_id uuid references cargorun.users(id),
  close_reason text
);

create table if not exists cargorun.eta_snapshots (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  vehicle_id uuid references cargorun.vehicles(id),
  telemetry_point_id uuid references cargorun.telemetry_points(id),
  target_order_point_id uuid references cargorun.order_points(id),
  eta_at timestamptz,
  distance_km numeric(12, 2),
  duration_min integer,
  planned_arrival_to timestamptz,
  delay_min integer,
  risk_level text not null,
  method text not null,
  calculated_at timestamptz not null default now()
);

create table if not exists cargorun.execution_geofence_states (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  order_point_id uuid not null references cargorun.order_points(id),
  vehicle_id uuid references cargorun.vehicles(id),
  is_inside boolean not null default false,
  last_telemetry_point_id uuid references cargorun.telemetry_points(id),
  entered_at timestamptz,
  exited_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (organization_id, order_id, order_point_id, vehicle_id)
);

create index if not exists idx_execution_events_order_created
  on cargorun.execution_events (organization_id, order_id, created_at);

create index if not exists idx_execution_incidents_order_status
  on cargorun.execution_incidents (organization_id, order_id, status, opened_at desc);

create index if not exists idx_eta_snapshots_order_calculated
  on cargorun.eta_snapshots (organization_id, order_id, calculated_at);
