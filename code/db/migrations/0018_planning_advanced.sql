create table if not exists cargorun.planning_boards (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  scope text not null,
  name text not null,
  city_key text not null default '*',
  city_label text,
  period_type text not null default 'day',
  period_start timestamptz not null,
  period_end timestamptz not null,
  filters jsonb not null default '{}',
  status text not null default 'active',
  current_revision_no bigint not null default 0,
  created_by_user_id uuid references cargorun.users(id),
  updated_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, scope, city_key, period_type, period_start, period_end),
  check (scope in ('city', 'vehicle')),
  check (period_type in ('shift', 'day', 'week')),
  check (status in ('active', 'archived')),
  check (period_end > period_start),
  check (
    (scope = 'city' and city_key <> '*')
    or (scope = 'vehicle' and city_key = '*')
  )
);

create table if not exists cargorun.planning_service_windows (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  kind text not null,
  status text not null default 'scheduled',
  availability_status text not null default 'unavailable',
  city_key text,
  city_label text,
  location_text text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  details jsonb not null default '{}',
  external_ref text,
  idempotency_key text not null,
  created_by_user_id uuid references cargorun.users(id),
  updated_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  check (kind in ('maintenance', 'repair', 'inspection', 'tire_service', 'wash', 'other')),
  check (status in ('scheduled', 'in_service', 'completed', 'cancelled')),
  check (availability_status in ('unavailable', 'available_with_warning')),
  check (ends_at > starts_at)
);

create table if not exists cargorun.planning_shift_handovers (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  from_driver_id uuid references cargorun.drivers(id),
  to_driver_id uuid references cargorun.drivers(id),
  city_key text,
  city_label text,
  location_text text,
  planned_start_at timestamptz not null,
  planned_end_at timestamptz not null,
  status text not null default 'planned',
  notes text,
  idempotency_key text not null,
  created_by_user_id uuid references cargorun.users(id),
  accepted_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  check (status in ('planned', 'in_progress', 'completed', 'cancelled')),
  check (planned_end_at > planned_start_at),
  check (
    from_driver_id is null
    or to_driver_id is null
    or from_driver_id <> to_driver_id
  )
);

create table if not exists cargorun.planning_availability_blocks (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  order_assignment_id uuid references cargorun.order_assignments(id) on delete set null,
  service_window_id uuid references cargorun.planning_service_windows(id) on delete set null,
  shift_handover_id uuid references cargorun.planning_shift_handovers(id) on delete set null,
  source_type text not null,
  availability_status text not null,
  reason_code text not null,
  reason_text text,
  city_key text,
  city_label text,
  location_text text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  confidence numeric(4, 3),
  details jsonb not null default '{}',
  idempotency_key text not null,
  created_by_user_id uuid references cargorun.users(id),
  updated_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  check (source_type in ('order_assignment', 'service_window', 'shift_handover', 'manual_block', 'recommendation_hold')),
  check (availability_status in ('available', 'available_soon', 'busy', 'service', 'handover', 'blocked')),
  check (ends_at > starts_at),
  check (confidence is null or (confidence >= 0 and confidence <= 1)),
  check (
    (source_type = 'order_assignment' and order_assignment_id is not null)
    or (source_type = 'service_window' and service_window_id is not null)
    or (source_type = 'shift_handover' and shift_handover_id is not null)
    or source_type in ('manual_block', 'recommendation_hold')
  )
);

create table if not exists cargorun.planning_vehicle_comments (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  vehicle_id uuid not null references cargorun.vehicles(id),
  order_id uuid references cargorun.orders(id) on delete set null,
  board_id uuid references cargorun.planning_boards(id) on delete set null,
  author_user_id uuid references cargorun.users(id),
  comment_type text not null default 'planning',
  visibility text not null default 'internal',
  body text not null,
  is_pinned boolean not null default false,
  pinned_until timestamptz,
  resolved_at timestamptz,
  resolved_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (comment_type in ('planning', 'booking', 'dispatcher', 'mechanic')),
  check (visibility in ('internal', 'dispatch_only', 'mechanic_only'))
);

create table if not exists cargorun.planning_next_trip_recommendations (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  board_id uuid references cargorun.planning_boards(id) on delete set null,
  vehicle_id uuid not null references cargorun.vehicles(id),
  current_order_id uuid references cargorun.orders(id) on delete set null,
  recommended_order_id uuid not null references cargorun.orders(id) on delete cascade,
  predicted_city_key text,
  predicted_city_label text,
  predicted_available_at timestamptz,
  score numeric(6, 3) not null,
  status text not null default 'proposed',
  reason_summary text not null,
  reason_details jsonb not null default '[]',
  deadhead_km numeric(12, 2),
  service_risk text not null default 'normal',
  idempotency_key text not null,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  check (score >= 0 and score <= 1),
  check (status in ('proposed', 'accepted', 'rejected', 'expired')),
  check (service_risk in ('low', 'normal', 'high')),
  check (current_order_id is null or current_order_id <> recommended_order_id)
);

create table if not exists cargorun.planning_recommendation_decisions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  recommendation_id uuid not null references cargorun.planning_next_trip_recommendations(id) on delete cascade,
  decision text not null,
  reason text,
  decided_by_user_id uuid not null references cargorun.users(id),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, recommendation_id),
  unique (organization_id, idempotency_key),
  check (decision in ('accepted', 'rejected')),
  check (decision = 'accepted' or coalesce(btrim(reason), '') <> '')
);

create table if not exists cargorun.planning_board_revisions (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  board_id uuid not null references cargorun.planning_boards(id) on delete cascade,
  revision_no bigint not null,
  trigger_type text not null,
  trigger_ref text,
  summary jsonb not null default '{}',
  snapshot_checksum text,
  idempotency_key text not null,
  created_by_user_id uuid references cargorun.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, board_id, revision_no),
  unique (organization_id, board_id, idempotency_key),
  check (trigger_type in ('manual', 'order', 'availability', 'telemetry', 'recommendation', 'system'))
);

create table if not exists cargorun.planning_board_rows (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  board_revision_id uuid not null references cargorun.planning_board_revisions(id) on delete cascade,
  vehicle_id uuid not null references cargorun.vehicles(id),
  current_order_id uuid references cargorun.orders(id) on delete set null,
  next_order_id uuid references cargorun.orders(id) on delete set null,
  active_availability_block_id uuid references cargorun.planning_availability_blocks(id) on delete set null,
  top_recommendation_id uuid references cargorun.planning_next_trip_recommendations(id) on delete set null,
  city_key text,
  city_label text,
  availability_status text not null,
  predicted_arrival_at timestamptz,
  idle_since timestamptz,
  delay_min integer,
  indicators jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (organization_id, board_revision_id, vehicle_id),
  check (availability_status in ('available', 'available_soon', 'busy', 'service', 'handover', 'blocked', 'unknown'))
);

create table if not exists cargorun.planning_board_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  board_id uuid not null references cargorun.planning_boards(id) on delete cascade,
  board_revision_id uuid references cargorun.planning_board_revisions(id) on delete set null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid,
  actor_user_id uuid references cargorun.users(id),
  idempotency_key text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (organization_id, board_id, idempotency_key),
  check (
    event_type in (
      'board_rebuilt',
      'availability_changed',
      'service_window_changed',
      'shift_handover_changed',
      'vehicle_comment_added',
      'vehicle_comment_resolved',
      'recommendation_created',
      'recommendation_decided'
    )
  ),
  check (
    entity_type in (
      'board',
      'availability_block',
      'service_window',
      'shift_handover',
      'vehicle_comment',
      'recommendation',
      'recommendation_decision',
      'order',
      'vehicle'
    )
  )
);

create index if not exists idx_planning_boards_org_scope_period
  on cargorun.planning_boards (organization_id, scope, status, period_start desc);

create index if not exists idx_planning_service_windows_vehicle_window
  on cargorun.planning_service_windows (organization_id, vehicle_id, starts_at, ends_at);

create unique index if not exists ux_planning_service_windows_vehicle_external_ref
  on cargorun.planning_service_windows (organization_id, vehicle_id, external_ref)
  where external_ref is not null;

create index if not exists idx_planning_shift_handovers_vehicle_window
  on cargorun.planning_shift_handovers (organization_id, vehicle_id, planned_start_at, planned_end_at);

create index if not exists idx_planning_availability_blocks_vehicle_window
  on cargorun.planning_availability_blocks (organization_id, vehicle_id, starts_at, ends_at);

create index if not exists idx_planning_availability_blocks_city_window
  on cargorun.planning_availability_blocks (organization_id, city_key, starts_at, ends_at);

create unique index if not exists ux_planning_availability_blocks_order_assignment
  on cargorun.planning_availability_blocks (organization_id, order_assignment_id)
  where order_assignment_id is not null;

create unique index if not exists ux_planning_availability_blocks_service_window
  on cargorun.planning_availability_blocks (organization_id, service_window_id)
  where service_window_id is not null;

create unique index if not exists ux_planning_availability_blocks_shift_handover
  on cargorun.planning_availability_blocks (organization_id, shift_handover_id)
  where shift_handover_id is not null;

create index if not exists idx_planning_vehicle_comments_vehicle_created
  on cargorun.planning_vehicle_comments (organization_id, vehicle_id, created_at desc);

create index if not exists idx_planning_recommendations_vehicle_status_created
  on cargorun.planning_next_trip_recommendations (organization_id, vehicle_id, status, created_at desc);

create index if not exists idx_planning_recommendations_order_status_created
  on cargorun.planning_next_trip_recommendations (organization_id, recommended_order_id, status, created_at desc);

create unique index if not exists ux_planning_recommendations_open_vehicle_order
  on cargorun.planning_next_trip_recommendations (organization_id, vehicle_id, recommended_order_id)
  where status = 'proposed';

create index if not exists idx_planning_recommendation_decisions_user_created
  on cargorun.planning_recommendation_decisions (organization_id, decided_by_user_id, created_at desc);

create index if not exists idx_planning_board_revisions_board_created
  on cargorun.planning_board_revisions (organization_id, board_id, created_at desc);

create index if not exists idx_planning_board_rows_revision_city_status
  on cargorun.planning_board_rows (organization_id, board_revision_id, city_key, availability_status);

create index if not exists idx_planning_board_events_board_created
  on cargorun.planning_board_events (organization_id, board_id, created_at desc);
