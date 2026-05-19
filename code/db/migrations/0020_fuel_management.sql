create table if not exists cargorun.fuel_stations (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  provider text not null,
  external_id text,
  station_code text,
  brand text not null,
  name text not null,
  status text not null default 'active',
  country_code text not null default 'RU',
  region text,
  city text,
  address_line text not null,
  lat numeric(10, 7) not null,
  lon numeric(10, 7) not null,
  geofence_radius_meters integer not null default 500,
  route_side text,
  accepted_products jsonb not null default '[]',
  services jsonb not null default '[]',
  accepted_card_providers jsonb not null default '[]',
  is_partner boolean not null default false,
  is_preferred boolean not null default false,
  metadata jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, station_code),
  check (status in ('draft', 'active', 'inactive', 'archived')),
  check (provider in ('manual', 'google', 'yandex', 'opti', 'fuel_provider', 'partner_feed')),
  check (geofence_radius_meters > 0),
  check (route_side is null or route_side in ('left', 'right', 'both', 'unknown'))
);

create table if not exists cargorun.fuel_cards (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  provider text not null,
  external_id text,
  card_number_mask text not null,
  card_holder_name text,
  status text not null default 'active',
  issuer_name text,
  currency text not null default 'RUB',
  vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  driver_id uuid references cargorun.drivers(id) on delete set null,
  allowed_products jsonb not null default '[]',
  features jsonb not null default '{}',
  expires_at timestamptz,
  blocked_at timestamptz,
  last_synced_at timestamptz,
  metadata jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider, card_number_mask),
  check (status in ('draft', 'active', 'blocked', 'expired', 'archived')),
  check (provider in ('manual', 'gazpromneft', 'lukoil', 'rosneft', 'tatneft', 'shell', 'bp', 'other'))
);

create table if not exists cargorun.fuel_card_limits (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  card_id uuid not null references cargorun.fuel_cards(id) on delete cascade,
  status text not null default 'active',
  period_type text not null,
  metric text not null,
  fuel_product text,
  station_id uuid references cargorun.fuel_stations(id) on delete set null,
  soft_limit numeric(14, 3),
  hard_limit numeric(14, 3),
  warning_threshold numeric(14, 3),
  block_on_hard_limit boolean not null default true,
  period_start timestamptz,
  period_end timestamptz,
  current_value numeric(14, 3) not null default 0,
  metadata jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, card_id, period_type, metric, fuel_product, station_id),
  check (status in ('active', 'paused', 'expired', 'archived')),
  check (period_type in ('day', 'week', 'month', 'billing_period', 'custom')),
  check (metric in ('liters', 'amount', 'transactions')),
  check (
    fuel_product is null
    or fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')
  ),
  check (soft_limit is null or soft_limit >= 0),
  check (hard_limit is null or hard_limit >= 0),
  check (warning_threshold is null or warning_threshold >= 0),
  check (current_value >= 0),
  check (hard_limit is null or soft_limit is null or hard_limit >= soft_limit),
  check (
    period_end is null
    or period_start is null
    or period_end >= period_start
  )
);

create table if not exists cargorun.fuel_policies (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  name text not null,
  status text not null default 'draft',
  scope_type text not null default 'organization',
  vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  driver_id uuid references cargorun.drivers(id) on delete set null,
  counterparty_id uuid references cargorun.counterparties(id) on delete set null,
  route_profile text,
  priority integer not null default 100,
  requires_full_tank_start boolean not null default false,
  min_reserve_pct numeric(5, 2),
  max_detour_km numeric(12, 2),
  night_refuel_allowed boolean not null default true,
  preferred_networks jsonb not null default '[]',
  forbidden_networks jsonb not null default '[]',
  valid_from timestamptz,
  valid_to timestamptz,
  metadata jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  check (status in ('draft', 'active', 'disabled', 'archived')),
  check (scope_type in ('organization', 'vehicle', 'driver', 'counterparty', 'route_profile')),
  check (priority > 0),
  check (min_reserve_pct is null or (min_reserve_pct >= 0 and min_reserve_pct <= 100)),
  check (max_detour_km is null or max_detour_km >= 0),
  check (valid_to is null or valid_from is null or valid_to >= valid_from),
  check (
    (scope_type = 'organization')
    or (scope_type = 'vehicle' and vehicle_id is not null)
    or (scope_type = 'driver' and driver_id is not null)
    or (scope_type = 'counterparty' and counterparty_id is not null)
    or (scope_type = 'route_profile' and coalesce(btrim(route_profile), '') <> '')
  )
);

create table if not exists cargorun.fuel_policy_rules (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  policy_id uuid not null references cargorun.fuel_policies(id) on delete cascade,
  rule_order integer not null,
  rule_type text not null,
  decision text not null,
  station_id uuid references cargorun.fuel_stations(id) on delete set null,
  fuel_product text,
  max_price_per_liter numeric(14, 2),
  min_discount_pct numeric(5, 2),
  max_volume_liters numeric(14, 3),
  max_amount numeric(14, 2),
  starts_at_local time,
  ends_at_local time,
  weekdays integer[],
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, policy_id, rule_order),
  check (rule_order > 0),
  check (rule_type in ('station', 'product', 'price_cap', 'discount_floor', 'time_window', 'approval')),
  check (decision in ('allow', 'prefer', 'forbid', 'require_approval')),
  check (
    fuel_product is null
    or fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')
  ),
  check (max_price_per_liter is null or max_price_per_liter >= 0),
  check (min_discount_pct is null or (min_discount_pct >= 0 and min_discount_pct <= 100)),
  check (max_volume_liters is null or max_volume_liters >= 0),
  check (max_amount is null or max_amount >= 0)
);

create table if not exists cargorun.fuel_station_prices (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  station_id uuid not null references cargorun.fuel_stations(id) on delete cascade,
  fuel_product text not null,
  provider text not null,
  source_type text not null default 'pump',
  currency text not null default 'RUB',
  price_per_liter numeric(14, 3) not null,
  effective_from timestamptz not null,
  effective_to timestamptz,
  confidence numeric(4, 3),
  is_available boolean not null default true,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, station_id, fuel_product, provider, effective_from),
  check (fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')),
  check (provider in ('manual', 'partner_feed', 'card_feed', 'market_feed', 'dispatcher_override')),
  check (source_type in ('pump', 'contract', 'card', 'manual_override', 'emergency')),
  check (price_per_liter >= 0),
  check (confidence is null or (confidence >= 0 and confidence <= 1)),
  check (effective_to is null or effective_to >= effective_from)
);

create table if not exists cargorun.fuel_station_discounts (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  station_id uuid not null references cargorun.fuel_stations(id) on delete cascade,
  card_id uuid references cargorun.fuel_cards(id) on delete set null,
  program_name text not null,
  source_type text not null,
  fuel_product text,
  discount_type text not null,
  discount_value numeric(14, 3) not null,
  min_volume_liters numeric(14, 3),
  max_volume_liters numeric(14, 3),
  is_stackable boolean not null default false,
  stacking_group text,
  valid_from timestamptz,
  valid_to timestamptz,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, station_id, program_name, card_id, valid_from),
  check (source_type in ('network', 'card', 'contract', 'manual')),
  check (
    fuel_product is null
    or fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')
  ),
  check (discount_type in ('percent', 'amount_per_liter', 'fixed_price')),
  check (discount_value >= 0),
  check (min_volume_liters is null or min_volume_liters >= 0),
  check (max_volume_liters is null or max_volume_liters >= 0),
  check (
    max_volume_liters is null
    or min_volume_liters is null
    or max_volume_liters >= min_volume_liters
  ),
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);

create table if not exists cargorun.fuel_route_plans (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  route_version_id uuid not null references cargorun.route_versions(id) on delete cascade,
  vehicle_id uuid references cargorun.vehicles(id) on delete set null,
  driver_id uuid references cargorun.drivers(id) on delete set null,
  policy_id uuid references cargorun.fuel_policies(id) on delete set null,
  preferred_card_id uuid references cargorun.fuel_cards(id) on delete set null,
  based_on_plan_id uuid references cargorun.fuel_route_plans(id) on delete set null,
  version_no integer not null default 1,
  status text not null default 'draft',
  source_type text not null default 'optimizer',
  reason_code text,
  starting_fuel_liters numeric(14, 3),
  reserve_target_pct numeric(5, 2),
  expected_consumption_liters numeric(14, 3),
  total_detour_km numeric(12, 2) not null default 0,
  total_planned_liters numeric(14, 3) not null default 0,
  total_planned_gross_amount numeric(14, 2) not null default 0,
  total_planned_discount_amount numeric(14, 2) not null default 0,
  total_planned_net_amount numeric(14, 2) not null default 0,
  approved_by_user_id uuid references cargorun.users(id),
  approved_at timestamptz,
  metadata jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, route_version_id, version_no),
  check (version_no > 0),
  check (status in ('draft', 'active', 'superseded', 'completed', 'cancelled')),
  check (source_type in ('manual', 'optimizer', 'rebuild', 'emergency')),
  check (starting_fuel_liters is null or starting_fuel_liters >= 0),
  check (reserve_target_pct is null or (reserve_target_pct >= 0 and reserve_target_pct <= 100)),
  check (expected_consumption_liters is null or expected_consumption_liters >= 0),
  check (total_detour_km >= 0),
  check (total_planned_liters >= 0),
  check (total_planned_gross_amount >= 0),
  check (total_planned_discount_amount >= 0),
  check (total_planned_net_amount >= 0)
);

create table if not exists cargorun.fuel_route_plan_stops (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  route_plan_id uuid not null references cargorun.fuel_route_plans(id) on delete cascade,
  station_id uuid not null references cargorun.fuel_stations(id) on delete restrict,
  selected_price_id uuid references cargorun.fuel_station_prices(id) on delete set null,
  selected_discount_id uuid references cargorun.fuel_station_discounts(id) on delete set null,
  selected_card_id uuid references cargorun.fuel_cards(id) on delete set null,
  policy_rule_id uuid references cargorun.fuel_policy_rules(id) on delete set null,
  stop_order integer not null,
  stop_kind text not null default 'primary',
  status text not null default 'planned',
  fuel_product text not null,
  planned_arrival_at timestamptz,
  planned_departure_at timestamptz,
  detour_km numeric(12, 2) not null default 0,
  distance_from_route_km numeric(12, 2),
  predicted_tank_before_liters numeric(14, 3),
  planned_liters numeric(14, 3) not null,
  target_tank_after_liters numeric(14, 3),
  planned_price_per_liter numeric(14, 3),
  planned_discount_amount numeric(14, 2) not null default 0,
  planned_net_amount numeric(14, 2) not null default 0,
  driver_message text,
  reason_summary text not null,
  needs_push boolean not null default true,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, route_plan_id, stop_order),
  check (stop_order > 0),
  check (stop_kind in ('primary', 'fallback', 'emergency')),
  check (status in ('planned', 'skipped', 'completed', 'missed', 'cancelled', 'fallback_used')),
  check (fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')),
  check (
    planned_departure_at is null
    or planned_arrival_at is null
    or planned_departure_at >= planned_arrival_at
  ),
  check (detour_km >= 0),
  check (distance_from_route_km is null or distance_from_route_km >= 0),
  check (predicted_tank_before_liters is null or predicted_tank_before_liters >= 0),
  check (planned_liters >= 0),
  check (target_tank_after_liters is null or target_tank_after_liters >= 0),
  check (planned_price_per_liter is null or planned_price_per_liter >= 0),
  check (planned_discount_amount >= 0),
  check (planned_net_amount >= 0)
);

create table if not exists cargorun.fuel_plan_rebuilds (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  route_version_id uuid not null references cargorun.route_versions(id) on delete cascade,
  old_route_plan_id uuid references cargorun.fuel_route_plans(id) on delete set null,
  new_route_plan_id uuid references cargorun.fuel_route_plans(id) on delete set null,
  rebuild_no integer not null,
  trigger_type text not null,
  trigger_ref text,
  status text not null default 'completed',
  diff_summary jsonb not null default '{}',
  requested_by_user_id uuid references cargorun.users(id),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, route_version_id, rebuild_no),
  check (rebuild_no > 0),
  check (trigger_type in ('route_changed', 'price_changed', 'discount_changed', 'limit_changed', 'policy_changed', 'sensor_changed', 'manual')),
  check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  check (completed_at is null or completed_at >= requested_at)
);

create table if not exists cargorun.fuel_sensor_links (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id) on delete cascade,
  tracker_sensor_id uuid not null references cargorun.tracker_sensors(id) on delete cascade,
  tank_code text not null,
  sensor_role text not null default 'level',
  status text not null default 'active',
  capacity_liters numeric(14, 3),
  calibration jsonb not null default '{}',
  installed_at timestamptz,
  removed_at timestamptz,
  last_synced_at timestamptz,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, tracker_sensor_id),
  check (sensor_role in ('level', 'flow', 'cap_open', 'temperature')),
  check (status in ('active', 'disabled', 'removed')),
  check (capacity_liters is null or capacity_liters >= 0),
  check (removed_at is null or installed_at is null or removed_at >= installed_at)
);

create table if not exists cargorun.fuel_sensor_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  sensor_link_id uuid not null references cargorun.fuel_sensor_links(id) on delete cascade,
  tracker_sensor_id uuid not null references cargorun.tracker_sensors(id) on delete cascade,
  vehicle_id uuid not null references cargorun.vehicles(id) on delete cascade,
  telemetry_point_id uuid references cargorun.telemetry_points(id) on delete set null,
  event_type text not null,
  captured_at timestamptz not null,
  fuel_level_liters numeric(14, 3),
  fuel_level_pct numeric(5, 2),
  delta_liters numeric(14, 3),
  confidence numeric(4, 3),
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (event_type in ('level_snapshot', 'refuel_detected', 'drain_detected', 'sensor_fault')),
  check (fuel_level_liters is null or fuel_level_liters >= 0),
  check (fuel_level_pct is null or (fuel_level_pct >= 0 and fuel_level_pct <= 100)),
  check (confidence is null or (confidence >= 0 and confidence <= 1))
);

create table if not exists cargorun.fuel_transactions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  route_plan_stop_id uuid references cargorun.fuel_route_plan_stops(id) on delete set null,
  station_id uuid references cargorun.fuel_stations(id) on delete set null,
  card_id uuid references cargorun.fuel_cards(id) on delete set null,
  vehicle_id uuid not null references cargorun.vehicles(id) on delete cascade,
  driver_id uuid references cargorun.drivers(id) on delete set null,
  source_type text not null,
  external_transaction_id text,
  status text not null default 'confirmed',
  occurred_at timestamptz not null,
  fuel_product text not null,
  liters numeric(14, 3) not null,
  unit_price numeric(14, 3),
  gross_amount numeric(14, 2),
  discount_amount numeric(14, 2) not null default 0,
  net_amount numeric(14, 2),
  currency text not null default 'RUB',
  odometer_km numeric(14, 2),
  fuel_level_before_liters numeric(14, 3),
  fuel_level_after_liters numeric(14, 3),
  trust_score numeric(4, 3),
  payload jsonb not null default '{}',
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_type in ('card', 'telematics', 'manual', 'erp')),
  check (status in ('draft', 'confirmed', 'reconciled', 'cancelled', 'suspected_fraud')),
  check (fuel_product in ('ai92', 'ai95', 'ai98', 'diesel', 'adblue', 'lng', 'cng', 'electric', 'other')),
  check (liters >= 0),
  check (unit_price is null or unit_price >= 0),
  check (gross_amount is null or gross_amount >= 0),
  check (discount_amount >= 0),
  check (net_amount is null or net_amount >= 0),
  check (odometer_km is null or odometer_km >= 0),
  check (fuel_level_before_liters is null or fuel_level_before_liters >= 0),
  check (fuel_level_after_liters is null or fuel_level_after_liters >= 0),
  check (trust_score is null or (trust_score >= 0 and trust_score <= 1))
);

create table if not exists cargorun.fuel_transaction_sensor_matches (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  transaction_id uuid not null references cargorun.fuel_transactions(id) on delete cascade,
  sensor_event_id uuid not null references cargorun.fuel_sensor_events(id) on delete cascade,
  match_type text not null,
  match_score numeric(4, 3) not null,
  delta_liters numeric(14, 3),
  discrepancy_liters numeric(14, 3),
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, transaction_id, sensor_event_id),
  check (match_type in ('fill', 'baseline', 'conflict', 'drain_after_refuel')),
  check (match_score >= 0 and match_score <= 1)
);

create table if not exists cargorun.fuel_station_proximity_alerts (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  route_plan_stop_id uuid references cargorun.fuel_route_plan_stops(id) on delete set null,
  station_id uuid not null references cargorun.fuel_stations(id) on delete cascade,
  vehicle_id uuid not null references cargorun.vehicles(id) on delete cascade,
  recipient_user_id uuid not null references cargorun.users(id) on delete cascade,
  notification_id uuid references cargorun.notifications(id) on delete set null,
  status text not null default 'scheduled',
  trigger_distance_meters integer not null default 2000,
  armed_at timestamptz,
  triggered_at timestamptz,
  acknowledged_at timestamptz,
  expires_at timestamptz,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status in ('scheduled', 'armed', 'triggered', 'dismissed', 'expired', 'cancelled')),
  check (trigger_distance_meters > 0),
  check (triggered_at is null or armed_at is null or triggered_at >= armed_at),
  check (acknowledged_at is null or triggered_at is null or acknowledged_at >= triggered_at),
  check (expires_at is null or expires_at >= created_at)
);

create table if not exists cargorun.fuel_report_snapshots (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  scope_type text not null,
  scope_id uuid not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  currency text not null default 'RUB',
  planned_stops_count integer not null default 0,
  actual_transactions_count integer not null default 0,
  over_limit_events_count integer not null default 0,
  unauthorized_station_events_count integer not null default 0,
  sensor_discrepancy_count integer not null default 0,
  planned_liters numeric(14, 3) not null default 0,
  actual_liters numeric(14, 3) not null default 0,
  planned_net_amount numeric(14, 2) not null default 0,
  actual_net_amount numeric(14, 2) not null default 0,
  savings_amount numeric(14, 2) not null default 0,
  payload jsonb not null default '{}',
  calculated_at timestamptz not null default now(),
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, scope_type, scope_id, period_start, period_end, currency),
  check (scope_type in ('organization', 'vehicle', 'driver', 'card', 'station', 'order', 'route_plan')),
  check (period_end > period_start),
  check (planned_stops_count >= 0),
  check (actual_transactions_count >= 0),
  check (over_limit_events_count >= 0),
  check (unauthorized_station_events_count >= 0),
  check (sensor_discrepancy_count >= 0),
  check (planned_liters >= 0),
  check (actual_liters >= 0),
  check (planned_net_amount >= 0),
  check (actual_net_amount >= 0)
);

create index if not exists idx_fuel_stations_org_brand_status
  on cargorun.fuel_stations (organization_id, brand, status, updated_at desc);

create unique index if not exists ux_fuel_stations_provider_external
  on cargorun.fuel_stations (organization_id, provider, external_id)
  where external_id is not null;

create index if not exists idx_fuel_cards_org_status_vehicle
  on cargorun.fuel_cards (organization_id, status, vehicle_id, updated_at desc);

create unique index if not exists ux_fuel_cards_provider_external
  on cargorun.fuel_cards (organization_id, provider, external_id)
  where external_id is not null;

create index if not exists idx_fuel_card_limits_card_status_period
  on cargorun.fuel_card_limits (organization_id, card_id, status, period_type, updated_at desc);

create index if not exists idx_fuel_policies_scope_priority
  on cargorun.fuel_policies (organization_id, scope_type, status, priority, updated_at desc);

create index if not exists idx_fuel_policy_rules_policy_order
  on cargorun.fuel_policy_rules (organization_id, policy_id, rule_order);

create index if not exists idx_fuel_station_prices_station_product_effective
  on cargorun.fuel_station_prices (organization_id, station_id, fuel_product, effective_from desc);

create index if not exists idx_fuel_station_discounts_station_product_validity
  on cargorun.fuel_station_discounts (organization_id, station_id, fuel_product, valid_from desc);

create index if not exists idx_fuel_route_plans_route_status_created
  on cargorun.fuel_route_plans (organization_id, route_version_id, status, created_at desc);

create unique index if not exists ux_fuel_route_plans_active_route_version
  on cargorun.fuel_route_plans (organization_id, route_version_id)
  where status = 'active';

create index if not exists idx_fuel_route_plan_stops_plan_order
  on cargorun.fuel_route_plan_stops (organization_id, route_plan_id, stop_order);

create index if not exists idx_fuel_route_plan_stops_station_status
  on cargorun.fuel_route_plan_stops (organization_id, station_id, status, planned_arrival_at);

create index if not exists idx_fuel_plan_rebuilds_route_requested
  on cargorun.fuel_plan_rebuilds (organization_id, route_version_id, requested_at desc);

create index if not exists idx_fuel_sensor_links_vehicle_status
  on cargorun.fuel_sensor_links (organization_id, vehicle_id, status, updated_at desc);

create unique index if not exists ux_fuel_sensor_links_vehicle_tank_role
  on cargorun.fuel_sensor_links (organization_id, vehicle_id, tank_code, sensor_role)
  where status = 'active';

create index if not exists idx_fuel_sensor_events_link_captured
  on cargorun.fuel_sensor_events (organization_id, sensor_link_id, captured_at desc);

create index if not exists idx_fuel_sensor_events_vehicle_type_captured
  on cargorun.fuel_sensor_events (organization_id, vehicle_id, event_type, captured_at desc);

create index if not exists idx_fuel_transactions_vehicle_occurred
  on cargorun.fuel_transactions (organization_id, vehicle_id, occurred_at desc);

create index if not exists idx_fuel_transactions_station_occurred
  on cargorun.fuel_transactions (organization_id, station_id, occurred_at desc);

create index if not exists idx_fuel_transactions_plan_stop_occurred
  on cargorun.fuel_transactions (organization_id, route_plan_stop_id, occurred_at desc);

create unique index if not exists ux_fuel_transactions_source_external
  on cargorun.fuel_transactions (organization_id, source_type, external_transaction_id)
  where external_transaction_id is not null;

create index if not exists idx_fuel_transaction_sensor_matches_transaction_created
  on cargorun.fuel_transaction_sensor_matches (organization_id, transaction_id, created_at desc);

create index if not exists idx_fuel_proximity_alerts_vehicle_status
  on cargorun.fuel_station_proximity_alerts (organization_id, vehicle_id, status, created_at desc);

create unique index if not exists ux_fuel_proximity_alerts_open_stop_user
  on cargorun.fuel_station_proximity_alerts (organization_id, route_plan_stop_id, recipient_user_id)
  where route_plan_stop_id is not null and status in ('scheduled', 'armed');

create index if not exists idx_fuel_report_snapshots_scope_period
  on cargorun.fuel_report_snapshots (organization_id, scope_type, scope_id, period_end desc);
