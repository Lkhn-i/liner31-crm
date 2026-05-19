alter table cargorun.order_documents
  drop constraint if exists order_documents_status_check;

alter table cargorun.order_documents
  add constraint order_documents_status_check
  check (status in ('draft', 'generated', 'attached', 'approved', 'sent', 'signed', 'rejected', 'archived'));

create table if not exists cargorun.document_edo_connections (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  provider text not null,
  name text not null,
  box_id text,
  base_url text,
  login text,
  credentials_ref text,
  status text not null default 'draft',
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, name),
  check (provider in ('diadoc')),
  check (status in ('draft', 'active', 'error', 'disabled'))
);

create table if not exists cargorun.document_edo_sends (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  provider text not null,
  connection_id uuid not null references cargorun.document_edo_connections(id),
  provider_document_id text,
  recipient_inn text,
  recipient_box_id text,
  idempotency_key text not null,
  provider_status text not null,
  internal_status text not null,
  status text not null,
  error_message text,
  sent_by_user_id uuid references cargorun.users(id),
  sent_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, document_id, connection_id, idempotency_key),
  check (provider in ('diadoc')),
  check (provider_status in ('queued', 'sent', 'delivered', 'signed', 'rejected', 'failed')),
  check (internal_status in ('draft', 'generated', 'attached', 'approved', 'sent', 'signed', 'rejected', 'archived')),
  check (status in ('sent', 'failed'))
);

create table if not exists cargorun.document_edo_status_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  edo_send_id uuid not null references cargorun.document_edo_sends(id) on delete cascade,
  provider text not null,
  provider_status text not null,
  internal_status text not null,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (provider in ('diadoc')),
  check (provider_status in ('queued', 'sent', 'delivered', 'signed', 'rejected', 'failed')),
  check (internal_status in ('draft', 'generated', 'attached', 'approved', 'sent', 'signed', 'rejected', 'archived'))
);

create table if not exists cargorun.document_original_deliveries (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  provider text not null,
  tracking_number text not null,
  planned_delivery_date date,
  status text not null default 'created',
  last_status_at timestamptz,
  error_message text,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, tracking_number),
  check (provider in ('russian_post', 'cdek')),
  check (status in ('created', 'accepted', 'in_transit', 'arrived', 'delivered', 'failed', 'unknown'))
);

create table if not exists cargorun.document_original_delivery_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  original_delivery_id uuid not null references cargorun.document_original_deliveries(id) on delete cascade,
  provider text not null,
  status text not null,
  occurred_at timestamptz not null,
  location text,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (provider in ('russian_post', 'cdek')),
  check (status in ('created', 'accepted', 'in_transit', 'arrived', 'delivered', 'failed', 'unknown'))
);

create index if not exists idx_document_edo_connections_org_provider
  on cargorun.document_edo_connections (organization_id, provider, status);

create index if not exists idx_document_edo_sends_document_sent
  on cargorun.document_edo_sends (organization_id, document_id, sent_at desc);

create index if not exists idx_document_edo_sends_order_sent
  on cargorun.document_edo_sends (organization_id, order_id, sent_at desc);

create index if not exists idx_document_edo_status_events_document_created
  on cargorun.document_edo_status_events (organization_id, document_id, created_at);

create index if not exists idx_document_original_deliveries_order_created
  on cargorun.document_original_deliveries (organization_id, order_id, created_at desc);

create index if not exists idx_document_original_deliveries_document_created
  on cargorun.document_original_deliveries (organization_id, document_id, created_at desc);

create index if not exists idx_document_original_delivery_events_delivery_occurred
  on cargorun.document_original_delivery_events (organization_id, original_delivery_id, occurred_at);
