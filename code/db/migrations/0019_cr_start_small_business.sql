create table if not exists cargorun.cr_start_tariff_plans (
  id uuid primary key,
  code text not null,
  name text not null,
  status text not null default 'draft',
  billing_period text not null default 'month',
  is_trial boolean not null default false,
  trial_days integer,
  max_active_vehicles integer,
  max_active_users integer,
  max_orders_per_period integer,
  max_documents_per_period integer,
  max_saved_addresses integer,
  max_return_load_requests_per_day integer,
  feature_flags jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code),
  check (status in ('draft', 'active', 'archived')),
  check (billing_period in ('day', 'month', 'quarter', 'year')),
  check (trial_days is null or trial_days >= 0),
  check (max_active_vehicles is null or max_active_vehicles >= 0),
  check (max_active_users is null or max_active_users >= 0),
  check (max_orders_per_period is null or max_orders_per_period >= 0),
  check (max_documents_per_period is null or max_documents_per_period >= 0),
  check (max_saved_addresses is null or max_saved_addresses >= 0),
  check (
    max_return_load_requests_per_day is null
    or max_return_load_requests_per_day >= 0
  )
);

create table if not exists cargorun.cr_start_organization_tariffs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  plan_id uuid not null references cargorun.cr_start_tariff_plans(id),
  status text not null default 'trial',
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  active_from timestamptz,
  active_to timestamptz,
  grace_ends_at timestamptz,
  auto_renew boolean not null default false,
  limit_snapshot jsonb not null default '{}',
  activated_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status in ('trial', 'active', 'grace', 'suspended', 'expired', 'cancelled')),
  check (
    trial_ends_at is null
    or trial_started_at is null
    or trial_ends_at >= trial_started_at
  ),
  check (
    active_to is null
    or active_from is null
    or active_to >= active_from
  ),
  check (
    grace_ends_at is null
    or active_to is null
    or grace_ends_at >= active_to
  )
);

create table if not exists cargorun.cr_start_quick_start_profiles (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  status text not null default 'draft',
  default_vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  default_driver_id uuid references cargorun.drivers(id) on delete set null,
  default_customer_id uuid references cargorun.counterparties(id) on delete set null,
  default_loading_address_id uuid references cargorun.addresses(id) on delete set null,
  default_unloading_address_id uuid references cargorun.addresses(id) on delete set null,
  default_template_id uuid references cargorun.document_templates(id) on delete set null,
  default_currency text not null default 'RUB',
  vat_mode text not null default 'with_vat',
  route_profile text not null default 'truck',
  settings jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  check (status in ('draft', 'active', 'archived')),
  check (vat_mode in ('with_vat', 'without_vat', 'mixed')),
  check (route_profile in ('truck', 'van', 'car'))
);

create table if not exists cargorun.cr_start_onboarding_sessions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  onboarding_mode text not null default 'self_service',
  status text not null default 'active',
  current_step_code text,
  quick_start_profile_id uuid references cargorun.cr_start_quick_start_profiles(id) on delete set null,
  organization_tariff_id uuid references cargorun.cr_start_organization_tariffs(id) on delete set null,
  started_by_user_id uuid references cargorun.users(id),
  completed_by_user_id uuid references cargorun.users(id),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (onboarding_mode in ('self_service', 'partner_assisted', 'migration')),
  check (status in ('draft', 'active', 'completed', 'skipped', 'expired')),
  check (completed_at is null or completed_at >= started_at)
);

create table if not exists cargorun.cr_start_onboarding_steps (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  session_id uuid not null references cargorun.cr_start_onboarding_sessions(id) on delete cascade,
  step_code text not null,
  sort_order integer not null,
  status text not null default 'pending',
  linked_entity_type text,
  linked_entity_id uuid,
  details jsonb not null default '{}',
  completed_by_user_id uuid references cargorun.users(id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, step_code),
  check (sort_order > 0),
  check (
    step_code in (
      'organization_profile',
      'first_vehicle',
      'first_driver',
      'first_customer',
      'first_address_pair',
      'first_order',
      'first_document',
      'first_finance_panel',
      'mobile_invite',
      'return_load_recommendation'
    )
  ),
  check (status in ('pending', 'in_progress', 'completed', 'skipped', 'blocked')),
  check (
    linked_entity_type is null
    or linked_entity_type in (
      'organization',
      'vehicle',
      'driver',
      'counterparty',
      'address',
      'order',
      'document_job',
      'tariff',
      'finance_panel',
      'return_load_recommendation'
    )
  )
);

create table if not exists cargorun.cr_start_usage_counters (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  organization_tariff_id uuid references cargorun.cr_start_organization_tariffs(id) on delete set null,
  metric_code text not null,
  period_type text not null default 'month',
  period_start timestamptz not null,
  period_end timestamptz not null,
  used_value integer not null default 0,
  soft_limit integer,
  hard_limit integer,
  blocked_at timestamptz,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, metric_code, period_type, period_start, period_end),
  check (
    metric_code in (
      'active_vehicles',
      'active_users',
      'orders_created',
      'documents_generated',
      'return_load_queries',
      'saved_addresses',
      'mobile_tasks_sent'
    )
  ),
  check (period_type in ('day', 'month', 'billing_period')),
  check (period_end > period_start),
  check (used_value >= 0),
  check (soft_limit is null or soft_limit >= 0),
  check (hard_limit is null or hard_limit >= 0),
  check (hard_limit is null or soft_limit is null or hard_limit >= soft_limit)
);

create table if not exists cargorun.cr_start_saved_addresses (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  address_id uuid references cargorun.addresses(id) on delete set null,
  owner_user_id uuid references cargorun.users(id) on delete set null,
  label text not null,
  visibility text not null default 'organization',
  kind text not null default 'favorite',
  original_text text not null,
  normalized_text text not null,
  lat numeric(10, 7),
  lon numeric(10, 7),
  source text not null default 'manual',
  usage_count integer not null default 0,
  last_used_at timestamptz,
  is_favorite boolean not null default true,
  details jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, owner_user_id, normalized_text, kind, visibility),
  check (visibility in ('organization', 'personal')),
  check (kind in ('loading', 'unloading', 'favorite', 'recent', 'customer', 'depot')),
  check (source in ('manual', 'routing_suggestion', 'counterparty_point', 'order_history')),
  check (usage_count >= 0)
);

create table if not exists cargorun.cr_start_address_suggestion_cache (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  query_text text not null,
  provider text not null default 'local',
  suggestion_rank integer not null,
  address_id uuid references cargorun.addresses(id) on delete set null,
  original_text text not null,
  normalized_text text not null,
  lat numeric(10, 7),
  lon numeric(10, 7),
  confidence numeric(4, 3),
  requires_confirmation boolean not null default false,
  selected_count integer not null default 0,
  last_selected_at timestamptz,
  payload jsonb not null default '{}',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, query_text, provider, normalized_text),
  check (provider in ('local', 'yandex', 'dadata', 'nominatim', 'manual')),
  check (suggestion_rank >= 1),
  check (confidence is null or (confidence >= 0 and confidence <= 1)),
  check (selected_count >= 0)
);

create table if not exists cargorun.cr_start_one_click_document_jobs (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid not null references cargorun.orders(id) on delete cascade,
  customer_id uuid references cargorun.counterparties(id) on delete set null,
  job_type text not null,
  status text not null default 'queued',
  delivery_channel text not null default 'download',
  recipient_email text,
  result_document_id uuid references cargorun.order_documents(id) on delete set null,
  result_invoice_id uuid references cargorun.finance_invoices(id) on delete set null,
  result_act_id uuid references cargorun.finance_acts(id) on delete set null,
  bundle_items jsonb not null default '[]',
  error_message text,
  idempotency_key text not null,
  requested_by_user_id uuid references cargorun.users(id),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, order_id, idempotency_key),
  check (
    job_type in (
      'contract_request',
      'waybill',
      'invoice',
      'act',
      'invoice_act',
      'invoice_act_contract'
    )
  ),
  check (status in ('queued', 'processing', 'generated', 'sent', 'failed', 'cancelled')),
  check (delivery_channel in ('download', 'email', 'edo')),
  check (
    delivery_channel <> 'email'
    or coalesce(btrim(recipient_email), '') <> ''
  )
);

create table if not exists cargorun.cr_start_finance_panel_snapshots (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  scope_type text not null,
  scope_id uuid not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  currency text not null default 'RUB',
  orders_count integer not null default 0,
  documents_waiting_count integer not null default 0,
  revenue_amount numeric(14, 2) not null default 0,
  expense_amount numeric(14, 2) not null default 0,
  margin_amount numeric(14, 2) not null default 0,
  paid_amount numeric(14, 2) not null default 0,
  outstanding_amount numeric(14, 2) not null default 0,
  overdue_amount numeric(14, 2) not null default 0,
  source_snapshot jsonb not null default '{}',
  calculated_at timestamptz not null default now(),
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, scope_type, scope_id, period_start, period_end, currency),
  check (scope_type in ('organization', 'vehicle', 'driver', 'order')),
  check (period_end > period_start),
  check (orders_count >= 0),
  check (documents_waiting_count >= 0),
  check (revenue_amount >= 0),
  check (expense_amount >= 0),
  check (paid_amount >= 0),
  check (outstanding_amount >= 0),
  check (overdue_amount >= 0)
);

create table if not exists cargorun.cr_start_return_load_recommendations (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  source_order_id uuid references cargorun.orders(id) on delete set null,
  vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  source_provider text not null,
  external_load_ref text not null,
  loading_address_id uuid references cargorun.addresses(id) on delete set null,
  unloading_address_id uuid references cargorun.addresses(id) on delete set null,
  loading_window_from timestamptz,
  loading_window_to timestamptz,
  unloading_window_from timestamptz,
  unloading_window_to timestamptz,
  price_amount numeric(14, 2),
  price_currency text not null default 'RUB',
  deadhead_km numeric(12, 2),
  loaded_km numeric(12, 2),
  score numeric(6, 3) not null,
  status text not null default 'new',
  reason_summary text not null,
  payload jsonb not null default '{}',
  expires_at timestamptz,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, source_provider, external_load_ref),
  check (source_provider in ('cr_loads', 'ati_su', 'atraks', 'loginet', 'manual')),
  check (score >= 0 and score <= 1),
  check (status in ('new', 'shown', 'saved', 'accepted', 'dismissed', 'expired')),
  check (price_amount is null or price_amount >= 0),
  check (deadhead_km is null or deadhead_km >= 0),
  check (loaded_km is null or loaded_km >= 0),
  check (
    loading_window_to is null
    or loading_window_from is null
    or loading_window_to >= loading_window_from
  ),
  check (
    unloading_window_to is null
    or unloading_window_from is null
    or unloading_window_to >= unloading_window_from
  )
);

create table if not exists cargorun.cr_start_return_load_actions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  recommendation_id uuid not null references cargorun.cr_start_return_load_recommendations(id) on delete cascade,
  action text not null,
  target_order_id uuid references cargorun.orders(id) on delete set null,
  actor_user_id uuid references cargorun.users(id),
  note text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  check (action in ('opened', 'saved', 'accepted', 'dismissed', 'converted_to_order'))
);

create index if not exists idx_cr_start_org_tariffs_org_status
  on cargorun.cr_start_organization_tariffs (organization_id, status, updated_at desc);

create index if not exists idx_cr_start_quick_profiles_org_status
  on cargorun.cr_start_quick_start_profiles (organization_id, status, updated_at desc);

create index if not exists idx_cr_start_onboarding_sessions_org_status
  on cargorun.cr_start_onboarding_sessions (organization_id, status, started_at desc);

create index if not exists idx_cr_start_onboarding_steps_session_order
  on cargorun.cr_start_onboarding_steps (organization_id, session_id, sort_order);

create index if not exists idx_cr_start_usage_counters_metric_period
  on cargorun.cr_start_usage_counters (organization_id, metric_code, period_end desc);

create index if not exists idx_cr_start_saved_addresses_lookup
  on cargorun.cr_start_saved_addresses (organization_id, visibility, kind, usage_count desc, updated_at desc);

create index if not exists idx_cr_start_address_cache_query
  on cargorun.cr_start_address_suggestion_cache (organization_id, query_text, updated_at desc);

create index if not exists idx_cr_start_document_jobs_order_created
  on cargorun.cr_start_one_click_document_jobs (organization_id, order_id, created_at desc);

create index if not exists idx_cr_start_document_jobs_status_created
  on cargorun.cr_start_one_click_document_jobs (organization_id, status, created_at desc);

create index if not exists idx_cr_start_finance_panel_scope_period
  on cargorun.cr_start_finance_panel_snapshots (organization_id, scope_type, scope_id, period_end desc);

create index if not exists idx_cr_start_return_loads_status_score
  on cargorun.cr_start_return_load_recommendations (organization_id, status, score desc, created_at desc);

create index if not exists idx_cr_start_return_loads_order_created
  on cargorun.cr_start_return_load_recommendations (organization_id, source_order_id, created_at desc);

create index if not exists idx_cr_start_return_load_actions_rec_created
  on cargorun.cr_start_return_load_actions (organization_id, recommendation_id, created_at desc);
