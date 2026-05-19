create schema if not exists cargorun;

create table if not exists cargorun.organizations (
  id uuid primary key,
  name text not null,
  status text not null default 'active',
  timezone text not null default 'Europe/Moscow',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cargorun.users (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  email text not null,
  phone text,
  full_name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, email)
);

create table if not exists cargorun.roles (
  id uuid primary key,
  organization_id uuid references cargorun.organizations(id),
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists cargorun.permissions (
  code text primary key,
  description text not null
);

create table if not exists cargorun.role_permissions (
  role_id uuid not null references cargorun.roles(id) on delete cascade,
  permission_code text not null references cargorun.permissions(code),
  primary key (role_id, permission_code)
);

create table if not exists cargorun.audit_logs (
  id uuid primary key,
  organization_id uuid references cargorun.organizations(id),
  actor_user_id uuid references cargorun.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_org_created
  on cargorun.audit_logs (organization_id, created_at desc);
