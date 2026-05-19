create table if not exists cargorun.report_jobs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  type text not null,
  period_from timestamptz,
  period_to timestamptz,
  status text not null default 'queued',
  requested_by_user_id uuid references cargorun.users(id),
  result jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (type in ('orders', 'plan_fact', 'drivers', 'counterparties', 'logisticians', 'receivables')),
  check (status in ('queued', 'running', 'completed', 'failed')),
  check (period_from is null or period_to is null or period_from <= period_to)
);

create table if not exists cargorun.report_exports (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  report_job_id uuid references cargorun.report_jobs(id) on delete set null,
  type text not null,
  period_from timestamptz,
  period_to timestamptz,
  format text not null default 'excel_xml',
  filename text not null,
  filters jsonb not null default '{}',
  columns jsonb not null default '[]',
  row_count integer not null default 0,
  generated_by_user_id uuid references cargorun.users(id),
  generated_at timestamptz not null default now(),
  check (type in ('orders', 'plan_fact', 'drivers', 'counterparties', 'logisticians', 'receivables')),
  check (format in ('excel_xml')),
  check (row_count >= 0),
  check (period_from is null or period_to is null or period_from <= period_to)
);

create index if not exists idx_report_jobs_org_type_period
  on cargorun.report_jobs (organization_id, type, period_from, period_to);

create index if not exists idx_report_jobs_org_status_updated
  on cargorun.report_jobs (organization_id, status, updated_at desc);

create index if not exists idx_report_jobs_requested_created
  on cargorun.report_jobs (organization_id, requested_by_user_id, created_at desc);

create index if not exists idx_report_exports_org_type_generated
  on cargorun.report_exports (organization_id, type, generated_at desc);
