create table if not exists cargorun.mobile_status_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  driver_id uuid not null references cargorun.drivers(id),
  user_id uuid not null references cargorun.users(id),
  action text not null,
  from_status text not null,
  to_status text not null,
  telemetry_point_id uuid references cargorun.telemetry_points(id),
  device_id text,
  lat numeric(10, 7),
  lon numeric(10, 7),
  captured_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.mobile_document_photos (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  order_point_id uuid references cargorun.order_points(id),
  driver_id uuid not null references cargorun.drivers(id),
  uploaded_by_user_id uuid not null references cargorun.users(id),
  file_id uuid not null references cargorun.file_records(id),
  filename text not null,
  content_type text not null,
  byte_size bigint not null,
  document_type text not null,
  captured_at timestamptz,
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.mobile_chat_messages (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  author_user_id uuid not null references cargorun.users(id),
  author_role text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table if not exists cargorun.mobile_push_subscriptions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  user_id uuid not null references cargorun.users(id),
  device_id text not null,
  platform text not null,
  token text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, device_id)
);

create table if not exists cargorun.mobile_push_notifications (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  user_id uuid not null references cargorun.users(id),
  title text not null,
  body text not null,
  status text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_mobile_status_events_order_created
  on cargorun.mobile_status_events (organization_id, order_id, created_at);

create index if not exists idx_mobile_document_photos_order_created
  on cargorun.mobile_document_photos (organization_id, order_id, created_at);

create index if not exists idx_mobile_chat_messages_order_created
  on cargorun.mobile_chat_messages (organization_id, order_id, created_at);

create index if not exists idx_mobile_push_notifications_user_created
  on cargorun.mobile_push_notifications (organization_id, user_id, created_at desc);
