alter table cargorun.document_edo_connections
  drop constraint if exists document_edo_connections_provider_check;

alter table cargorun.document_edo_connections
  add constraint document_edo_connections_provider_check
  check (provider in ('diadoc', 'astral_epd'));

create table if not exists cargorun.document_certificates (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  owner_user_id uuid not null references cargorun.users(id),
  subject_name text not null,
  thumbprint text not null,
  issuer_name text not null,
  serial_number text not null,
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  status text not null,
  credentials_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, thumbprint),
  check (status in ('active', 'expired', 'revoked')),
  check (valid_to > valid_from)
);

create table if not exists cargorun.document_etrns (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  source_document_id uuid not null references cargorun.order_documents(id),
  number text not null,
  status text not null,
  operator_provider text,
  operator_document_id text,
  snapshot jsonb not null default '{}',
  created_by_user_id uuid not null references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number),
  check (status in ('draft', 'titles_prepared', 'signed', 'sent', 'accepted', 'rejected', 'completed')),
  check (operator_provider is null or operator_provider in ('astral_epd'))
);

create table if not exists cargorun.document_etrn_titles (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  etrn_id uuid not null references cargorun.document_etrns(id) on delete cascade,
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  role text not null,
  participant jsonb not null default '{}',
  status text not null,
  payload jsonb not null default '{}',
  signature_id uuid,
  certificate_id uuid references cargorun.document_certificates(id),
  signed_by_user_id uuid references cargorun.users(id),
  signed_at timestamptz,
  operator_title_id text,
  operator_status text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, etrn_id, role),
  check (role in ('shipper', 'carrier', 'consignee', 'driver')),
  check (status in ('draft', 'signed', 'sent', 'accepted', 'rejected')),
  check (operator_status is null or operator_status in ('queued', 'sent', 'accepted', 'rejected', 'failed'))
);

create table if not exists cargorun.document_legal_signatures (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  document_id uuid not null references cargorun.order_documents(id),
  etrn_id uuid not null references cargorun.document_etrns(id) on delete cascade,
  title_id uuid not null references cargorun.document_etrn_titles(id) on delete cascade,
  certificate_id uuid not null references cargorun.document_certificates(id),
  algorithm text not null,
  content_hash text not null,
  signature_value text not null,
  verification_status text not null,
  signed_file_id uuid not null references cargorun.file_records(id),
  signed_by_user_id uuid not null references cargorun.users(id),
  signed_at timestamptz not null,
  verified_at timestamptz,
  unique (organization_id, title_id),
  check (algorithm in ('cades_bes')),
  check (verification_status in ('valid', 'invalid'))
);

alter table cargorun.document_etrn_titles
  drop constraint if exists document_etrn_titles_signature_id_fkey;

alter table cargorun.document_etrn_titles
  add constraint document_etrn_titles_signature_id_fkey
  foreign key (signature_id) references cargorun.document_legal_signatures(id);

create table if not exists cargorun.document_signed_locks (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  document_id uuid not null references cargorun.order_documents(id),
  file_id uuid not null references cargorun.file_records(id),
  signature_id uuid not null references cargorun.document_legal_signatures(id),
  content_hash text not null,
  locked_by_user_id uuid not null references cargorun.users(id),
  locked_at timestamptz not null,
  unique (organization_id, document_id),
  unique (organization_id, file_id)
);

create table if not exists cargorun.document_etrn_operator_sends (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  etrn_id uuid not null references cargorun.document_etrns(id) on delete cascade,
  title_id uuid not null references cargorun.document_etrn_titles(id) on delete cascade,
  connection_id uuid not null references cargorun.document_edo_connections(id),
  provider text not null,
  operator_document_id text not null,
  operator_title_id text not null,
  idempotency_key text not null,
  provider_status text not null,
  status text not null,
  error_message text,
  sent_by_user_id uuid not null references cargorun.users(id),
  sent_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, etrn_id, title_id, connection_id, idempotency_key),
  check (provider in ('astral_epd')),
  check (provider_status in ('queued', 'sent', 'accepted', 'rejected', 'failed')),
  check (status in ('sent', 'failed'))
);

create table if not exists cargorun.document_etrn_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  etrn_id uuid not null references cargorun.document_etrns(id) on delete cascade,
  title_id uuid references cargorun.document_etrn_titles(id) on delete cascade,
  type text not null,
  status text not null,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (type in ('created', 'title_signed', 'title_sent', 'status', 'error')),
  check (status in ('draft', 'titles_prepared', 'signed', 'sent', 'accepted', 'rejected', 'completed', 'failed'))
);

create index if not exists idx_document_certificates_org_owner
  on cargorun.document_certificates (organization_id, owner_user_id, status);

create index if not exists idx_document_etrns_order_created
  on cargorun.document_etrns (organization_id, order_id, created_at desc);

create index if not exists idx_document_etrn_titles_etrn_role
  on cargorun.document_etrn_titles (organization_id, etrn_id, role);

create index if not exists idx_document_legal_signatures_document_signed
  on cargorun.document_legal_signatures (organization_id, document_id, signed_at desc);

create index if not exists idx_document_signed_locks_document
  on cargorun.document_signed_locks (organization_id, document_id);

create index if not exists idx_document_etrn_operator_sends_etrn_sent
  on cargorun.document_etrn_operator_sends (organization_id, etrn_id, sent_at desc);

create index if not exists idx_document_etrn_events_etrn_created
  on cargorun.document_etrn_events (organization_id, etrn_id, created_at);
