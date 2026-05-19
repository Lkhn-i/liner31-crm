alter table cargorun.vehicles
  add column if not exists external_ids jsonb not null default '{}',
  add column if not exists archived_at timestamptz,
  add column if not exists tracker_id text,
  add column if not exists group_id uuid,
  add column if not exists column_id uuid;

alter table cargorun.trailers
  add column if not exists external_ids jsonb not null default '{}',
  add column if not exists archived_at timestamptz,
  add column if not exists trailer_type text;

alter table cargorun.drivers
  add column if not exists external_ids jsonb not null default '{}',
  add column if not exists archived_at timestamptz,
  add column if not exists license_number text;

alter table cargorun.counterparties
  add column if not exists external_ids jsonb not null default '{}',
  add column if not exists archived_at timestamptz,
  add column if not exists type text not null default 'customer',
  add column if not exists contact_name text,
  add column if not exists contact_phone text;

create table if not exists cargorun.vehicle_groups (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists cargorun.transport_columns (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  dispatcher_user_id uuid references cargorun.users(id),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists cargorun.couplings (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  trailer_id uuid references cargorun.trailers(id),
  driver_id uuid references cargorun.drivers(id),
  status text not null default 'active',
  valid_from timestamptz,
  valid_to timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.addresses (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  original_text text not null,
  normalized_text text not null,
  lat numeric(10, 7),
  lon numeric(10, 7),
  confidence numeric(4, 3),
  source text not null default 'manual',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.counterparty_points (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  counterparty_id uuid not null references cargorun.counterparties(id),
  name text not null,
  address_id uuid not null references cargorun.addresses(id),
  contact_name text,
  contact_phone text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.geofences (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  type text not null,
  purpose text not null,
  center_lat numeric(10, 7),
  center_lon numeric(10, 7),
  radius_m int,
  geometry jsonb,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.import_jobs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  entity_type text not null,
  status text not null,
  rows_total int not null,
  rows_success int not null,
  rows_failed int not null,
  errors jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create index if not exists idx_vehicles_org_status
  on cargorun.vehicles (organization_id, status);

create index if not exists idx_drivers_org_status
  on cargorun.drivers (organization_id, status);

create index if not exists idx_counterparty_points_counterparty
  on cargorun.counterparty_points (organization_id, counterparty_id);

create index if not exists idx_addresses_org_text
  on cargorun.addresses (organization_id, normalized_text);
