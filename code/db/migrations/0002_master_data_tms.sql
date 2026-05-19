create table if not exists cargorun.vehicles (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  plate_number text not null,
  vin text,
  brand text,
  model text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, plate_number)
);

create table if not exists cargorun.trailers (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  plate_number text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, plate_number)
);

create table if not exists cargorun.drivers (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  user_id uuid references cargorun.users(id),
  full_name text not null,
  phone text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.counterparties (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  inn text,
  kpp text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.orders (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  number text not null,
  source text not null default 'manual',
  status text not null default 'draft',
  customer_id uuid references cargorun.counterparties(id),
  responsible_user_id uuid references cargorun.users(id),
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  price_amount numeric(14, 2),
  price_currency text not null default 'RUB',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number)
);

create table if not exists cargorun.order_points (
  id uuid primary key,
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  type text not null,
  sequence int not null,
  address_text text not null,
  lat numeric(10, 7),
  lon numeric(10, 7),
  planned_arrival_from timestamptz,
  planned_arrival_to timestamptz,
  status text not null default 'planned',
  created_at timestamptz not null default now(),
  unique (order_id, sequence)
);

create table if not exists cargorun.order_assignments (
  id uuid primary key,
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  vehicle_id uuid references cargorun.vehicles(id),
  trailer_id uuid references cargorun.trailers(id),
  driver_id uuid references cargorun.drivers(id),
  status text not null default 'planned',
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_org_status
  on cargorun.orders (organization_id, status);
