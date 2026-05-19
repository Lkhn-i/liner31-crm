create table if not exists cargorun.order_price_changes (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  from_amount numeric(14, 2),
  from_currency text,
  to_amount numeric(14, 2) not null,
  to_currency text not null,
  reason text not null,
  comment text,
  changed_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  check (to_amount >= 0),
  check (reason in ('manual_update', 'correction', 'customer_change', 'discount', 'indexation', 'other'))
);

create table if not exists cargorun.finance_items (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  type text not null,
  category text not null,
  description text,
  amount numeric(14, 2) not null,
  tax_rate numeric(5, 2) not null default 0,
  tax_amount numeric(14, 2) not null default 0,
  total_amount numeric(14, 2) not null,
  currency text not null,
  occurred_at timestamptz not null default now(),
  source_document_id uuid references cargorun.order_documents(id),
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  check (type in ('expense', 'income')),
  check (amount > 0),
  check (tax_rate >= 0 and tax_rate <= 100),
  check (tax_amount >= 0),
  check (total_amount >= amount)
);

create table if not exists cargorun.finance_invoices (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  number text not null,
  status text not null default 'issued',
  amount numeric(14, 2) not null,
  paid_amount numeric(14, 2) not null default 0,
  outstanding_amount numeric(14, 2) not null,
  currency text not null,
  issued_at timestamptz not null default now(),
  due_at timestamptz,
  source_calculation jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number),
  check (status in ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled')),
  check (amount >= 0),
  check (paid_amount >= 0),
  check (outstanding_amount >= 0),
  check (paid_amount <= amount)
);

create table if not exists cargorun.finance_acts (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  number text not null,
  status text not null default 'issued',
  amount numeric(14, 2) not null,
  currency text not null,
  issued_at timestamptz not null default now(),
  signed_at timestamptz,
  source_invoice_id uuid references cargorun.finance_invoices(id),
  source_calculation jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number),
  check (status in ('draft', 'issued', 'signed', 'cancelled')),
  check (amount >= 0)
);

create table if not exists cargorun.finance_payments (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  invoice_id uuid not null references cargorun.finance_invoices(id) on delete cascade,
  amount numeric(14, 2) not null,
  currency text not null,
  paid_at timestamptz not null default now(),
  source text not null default 'manual',
  external_reference text,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  check (amount > 0),
  check (source in ('manual', 'bank_import_stub'))
);

create index if not exists idx_order_price_changes_order_created
  on cargorun.order_price_changes (organization_id, order_id, created_at);

create index if not exists idx_finance_items_order_type_occurred
  on cargorun.finance_items (organization_id, order_id, type, occurred_at desc);

create index if not exists idx_finance_invoices_order_status
  on cargorun.finance_invoices (organization_id, order_id, status);

create index if not exists idx_finance_invoices_due_status
  on cargorun.finance_invoices (organization_id, due_at, status);

create index if not exists idx_finance_acts_order_created
  on cargorun.finance_acts (organization_id, order_id, created_at desc);

create index if not exists idx_finance_payments_invoice_paid
  on cargorun.finance_payments (organization_id, invoice_id, paid_at desc);
