create table if not exists cargorun.sessions (
  id uuid primary key,
  access_token_hash text not null unique,
  refresh_token_hash text not null unique,
  user_id uuid not null references cargorun.users(id),
  organization_id uuid not null references cargorun.organizations(id),
  client_type text,
  device_id text,
  device_label text,
  mobile_role_bundle text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz
);

create table if not exists cargorun.invitations (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  email text not null,
  role_codes text[] not null,
  token_hash text not null unique,
  status text not null default 'pending',
  invited_by_user_id uuid not null references cargorun.users(id),
  accepted_by_user_id uuid references cargorun.users(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.password_reset_requests (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  user_id uuid not null references cargorun.users(id),
  token_hash text not null unique,
  status text not null default 'pending',
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table if not exists cargorun.file_records (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  filename text not null,
  content_type text not null,
  byte_size bigint not null,
  entity_type text,
  entity_id uuid,
  storage_key text not null,
  uploaded_by_user_id uuid not null references cargorun.users(id),
  created_at timestamptz not null default now()
);

create table if not exists cargorun.notifications (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  user_id uuid not null references cargorun.users(id),
  type text not null,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cargorun.feature_flags (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  key text not null,
  enabled boolean not null default false,
  description text not null,
  updated_at timestamptz not null default now(),
  unique (organization_id, key)
);

create index if not exists idx_sessions_user_active
  on cargorun.sessions (user_id, expires_at)
  where revoked_at is null;

create index if not exists idx_password_reset_requests_org_status
  on cargorun.password_reset_requests (organization_id, status, requested_at desc);

create index if not exists idx_notifications_user_created
  on cargorun.notifications (organization_id, user_id, created_at desc);
