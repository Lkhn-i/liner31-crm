alter table cargorun.orders
  add column if not exists cargo jsonb,
  add column if not exists cancelled_reason text,
  add column if not exists completed_at timestamptz;

alter table cargorun.order_points
  add column if not exists address_id uuid,
  add column if not exists actual_arrival_at timestamptz,
  add column if not exists actual_departure_at timestamptz,
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists updated_at timestamptz not null default now();

alter table cargorun.order_assignments
  add column if not exists organization_id uuid references cargorun.organizations(id),
  add column if not exists warning text,
  add column if not exists valid_from timestamptz,
  add column if not exists valid_to timestamptz,
  add column if not exists created_by_user_id uuid references cargorun.users(id),
  add column if not exists updated_at timestamptz not null default now();

update cargorun.order_assignments assignment
set organization_id = orders.organization_id
from cargorun.orders orders
where assignment.order_id = orders.id
  and assignment.organization_id is null;

alter table cargorun.order_assignments
  alter column organization_id set not null;

create table if not exists cargorun.order_history_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  type text not null,
  actor_user_id uuid references cargorun.users(id),
  from_status text,
  to_status text,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists cargorun.order_comments (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  author_user_id uuid references cargorun.users(id),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_history_order_created
  on cargorun.order_history_events (organization_id, order_id, created_at);

create index if not exists idx_order_comments_order_created
  on cargorun.order_comments (organization_id, order_id, created_at);

create index if not exists idx_order_assignments_vehicle_window
  on cargorun.order_assignments (organization_id, vehicle_id, valid_from, valid_to);
