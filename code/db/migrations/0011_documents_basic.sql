create table if not exists cargorun.document_templates (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  code text not null,
  name text not null,
  type text not null,
  version integer not null,
  status text not null default 'draft',
  body text not null,
  variables jsonb not null default '[]',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code, version),
  check (version > 0),
  check (type in ('contract_request', 'waybill', 'custom')),
  check (status in ('draft', 'active', 'archived'))
);

create table if not exists cargorun.order_documents (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  type text not null,
  source text not null,
  template_id uuid references cargorun.document_templates(id),
  title text not null,
  version integer not null,
  status text not null,
  file_id uuid not null references cargorun.file_records(id),
  content text,
  data_snapshot jsonb not null default '{}',
  generated_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, order_id, type, version),
  check (version > 0),
  check (type in ('contract_request', 'waybill', 'attachment', 'driver_photo')),
  check (source in ('template', 'manual_attachment', 'mobile_driver')),
  check (status in ('draft', 'generated', 'attached', 'approved', 'sent', 'signed', 'archived'))
);

create table if not exists cargorun.document_status_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_user_id uuid references cargorun.users(id),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.document_email_logs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id) on delete cascade,
  recipient_email text not null,
  subject text not null,
  body text not null,
  status text not null,
  provider text not null default 'email_stub',
  error_message text,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  check (status in ('queued_stub', 'sent_stub', 'failed_stub')),
  check (provider in ('email_stub'))
);

create index if not exists idx_document_templates_org_type_status
  on cargorun.document_templates (organization_id, type, status, version desc);

create index if not exists idx_order_documents_order_created
  on cargorun.order_documents (organization_id, order_id, created_at desc);

create index if not exists idx_order_documents_order_type_version
  on cargorun.order_documents (organization_id, order_id, type, version desc);

create index if not exists idx_document_status_events_document_created
  on cargorun.document_status_events (organization_id, document_id, created_at);

create index if not exists idx_document_email_logs_document_created
  on cargorun.document_email_logs (organization_id, document_id, created_at desc);
