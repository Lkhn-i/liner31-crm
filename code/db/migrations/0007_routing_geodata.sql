alter table cargorun.order_points
  add column if not exists geocode_confidence numeric(4, 3),
  add column if not exists requires_geocode_confirmation boolean not null default false;

create table if not exists cargorun.route_versions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid references cargorun.orders(id) on delete cascade,
  status text not null,
  source text not null,
  distance_km numeric(12, 2) not null,
  duration_min integer not null,
  geometry jsonb not null default '[]',
  provider text not null,
  algorithm_version text not null,
  profile jsonb not null default '{}',
  geocoding jsonb not null default '[]',
  warnings jsonb not null default '[]',
  based_on_route_version_id uuid references cargorun.route_versions(id),
  manual_edit_comment text,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);

create table if not exists cargorun.route_templates (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  point_addresses jsonb not null default '[]',
  profile jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.order_point_geofences (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  order_point_id uuid not null references cargorun.order_points(id) on delete cascade,
  name text not null,
  center_lat numeric(9, 6) not null,
  center_lon numeric(9, 6) not null,
  radius_meters integer not null,
  source text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_route_versions_order_created
  on cargorun.route_versions (organization_id, order_id, created_at desc);

create index if not exists idx_route_templates_org_name
  on cargorun.route_templates (organization_id, name);

create index if not exists idx_order_point_geofences_order
  on cargorun.order_point_geofences (organization_id, order_id, order_point_id);
