create or replace function cargorun.normalize_counterparty_key(value text)
returns text
language sql
immutable
as $$
  select regexp_replace(
    translate(lower(btrim(coalesce(value, ''))), '«»"', ''),
    '\s+',
    ' ',
    'g'
  );
$$;

alter table cargorun.counterparties
  add column if not exists type text not null default 'customer',
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists carrier_profile jsonb not null default '{}';

update cargorun.counterparties
set carrier_profile = case
  when type = 'carrier' then
    case
      when jsonb_typeof(coalesce(carrier_profile, '{}'::jsonb)) = 'object' then
        coalesce(carrier_profile, '{}'::jsonb) || jsonb_build_object(
          'blockReasons', coalesce(carrier_profile -> 'blockReasons', '[]'::jsonb),
          'correctionRules', coalesce(carrier_profile -> 'correctionRules', '[]'::jsonb)
        )
      else jsonb_build_object(
        'blockReasons', '[]'::jsonb,
        'correctionRules', '[]'::jsonb
      )
    end
  else '{}'::jsonb
end
where carrier_profile is null
  or type <> 'carrier'
  or carrier_profile = '{}'::jsonb
  or not (carrier_profile ? 'blockReasons')
  or not (carrier_profile ? 'correctionRules');

alter table cargorun.counterparties
  drop constraint if exists counterparties_type_check;

alter table cargorun.counterparties
  add constraint counterparties_type_check
  check (type in ('customer', 'shipper', 'consignee', 'carrier', 'supplier'));

alter table cargorun.counterparties
  drop constraint if exists counterparties_external_ids_object_check;

alter table cargorun.counterparties
  add constraint counterparties_external_ids_object_check
  check (jsonb_typeof(external_ids) = 'object');

alter table cargorun.counterparties
  drop constraint if exists counterparties_carrier_profile_object_check;

alter table cargorun.counterparties
  add constraint counterparties_carrier_profile_object_check
  check (jsonb_typeof(carrier_profile) = 'object');

alter table cargorun.counterparties
  drop constraint if exists counterparties_non_carrier_profile_check;

alter table cargorun.counterparties
  add constraint counterparties_non_carrier_profile_check
  check (type = 'carrier' or carrier_profile = '{}'::jsonb);

create unique index if not exists uq_counterparties_org_id
  on cargorun.counterparties (organization_id, id);

create index if not exists idx_counterparties_org_type_status
  on cargorun.counterparties (organization_id, type, status);

create index if not exists idx_counterparties_active_identity_inn_kpp
  on cargorun.counterparties (
    organization_id,
    type,
    cargorun.normalize_counterparty_key(inn),
    cargorun.normalize_counterparty_key(kpp)
  )
  where archived_at is null
    and status <> 'archived'
    and cargorun.normalize_counterparty_key(inn) <> '';

create index if not exists idx_counterparties_active_identity_name
  on cargorun.counterparties (
    organization_id,
    type,
    cargorun.normalize_counterparty_key(name)
  )
  where archived_at is null
    and status <> 'archived'
    and cargorun.normalize_counterparty_key(inn) = '';

create index if not exists idx_counterparties_active_external_ids
  on cargorun.counterparties
  using gin (external_ids jsonb_path_ops)
  where archived_at is null
    and status <> 'archived'
    and external_ids <> '{}'::jsonb;

create or replace function cargorun.enforce_counterparty_identity_guard()
returns trigger
language plpgsql
as $$
declare
  normalized_inn text;
  normalized_kpp text;
  normalized_name text;
  external_pair record;
begin
  new.external_ids := coalesce(new.external_ids, '{}'::jsonb);
  new.carrier_profile := coalesce(new.carrier_profile, '{}'::jsonb);

  if jsonb_typeof(new.external_ids) <> 'object' then
    raise exception using
      errcode = '23514',
      message = 'counterparties.external_ids must be a json object';
  end if;

  if new.type = 'carrier' then
    if jsonb_typeof(new.carrier_profile) <> 'object' then
      raise exception using
        errcode = '23514',
        message = 'counterparties.carrier_profile must be a json object';
    end if;
    new.carrier_profile := new.carrier_profile || jsonb_build_object(
      'blockReasons', coalesce(new.carrier_profile -> 'blockReasons', '[]'::jsonb),
      'correctionRules', coalesce(new.carrier_profile -> 'correctionRules', '[]'::jsonb)
    );
  else
    new.carrier_profile := '{}'::jsonb;
  end if;

  if new.archived_at is not null or new.status = 'archived' then
    return new;
  end if;

  normalized_inn := cargorun.normalize_counterparty_key(new.inn);
  normalized_kpp := cargorun.normalize_counterparty_key(new.kpp);
  normalized_name := cargorun.normalize_counterparty_key(new.name);

  if normalized_inn <> '' then
    if exists (
      select 1
      from cargorun.counterparties existing
      where existing.organization_id = new.organization_id
        and existing.id <> new.id
        and existing.archived_at is null
        and existing.status <> 'archived'
        and existing.type = new.type
        and cargorun.normalize_counterparty_key(existing.inn) = normalized_inn
        and cargorun.normalize_counterparty_key(existing.kpp) = normalized_kpp
    ) then
      raise exception using
        errcode = '23505',
        message = format(
          'Active counterparty duplicate by type/inn/kpp in organization %s: %s / %s / %s',
          new.organization_id,
          new.type,
          coalesce(new.inn, ''),
          coalesce(new.kpp, '')
        );
    end if;
  elsif normalized_name <> '' then
    if exists (
      select 1
      from cargorun.counterparties existing
      where existing.organization_id = new.organization_id
        and existing.id <> new.id
        and existing.archived_at is null
        and existing.status <> 'archived'
        and existing.type = new.type
        and cargorun.normalize_counterparty_key(existing.inn) = ''
        and cargorun.normalize_counterparty_key(existing.name) = normalized_name
    ) then
      raise exception using
        errcode = '23505',
        message = format(
          'Active counterparty duplicate by type/name in organization %s: %s / %s',
          new.organization_id,
          new.type,
          coalesce(new.name, '')
        );
    end if;
  end if;

  for external_pair in
    select btrim(key) as external_system, btrim(value) as external_id
    from jsonb_each_text(new.external_ids)
    where btrim(key) <> ''
      and btrim(value) <> ''
  loop
    if exists (
      select 1
      from cargorun.counterparties existing
      where existing.organization_id = new.organization_id
        and existing.id <> new.id
        and existing.archived_at is null
        and existing.status <> 'archived'
        and existing.external_ids @> jsonb_build_object(external_pair.external_system, external_pair.external_id)
    ) then
      raise exception using
        errcode = '23505',
        message = format(
          'Active counterparty duplicate by external id in organization %s: %s=%s',
          new.organization_id,
          external_pair.external_system,
          external_pair.external_id
        );
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_counterparties_identity_guard on cargorun.counterparties;

create trigger trg_counterparties_identity_guard
before insert or update of organization_id, type, name, inn, kpp, external_ids, carrier_profile, status, archived_at
on cargorun.counterparties
for each row
execute function cargorun.enforce_counterparty_identity_guard();

alter table cargorun.orders
  add column if not exists carrier_counterparty_id uuid;

alter table cargorun.orders
  drop constraint if exists orders_carrier_counterparty_org_fkey;

alter table cargorun.orders
  add constraint orders_carrier_counterparty_org_fkey
  foreign key (organization_id, carrier_counterparty_id)
  references cargorun.counterparties (organization_id, id);

create index if not exists idx_orders_carrier_counterparty
  on cargorun.orders (organization_id, carrier_counterparty_id)
  where carrier_counterparty_id is not null;

create or replace function cargorun.enforce_order_carrier_counterparty_guard()
returns trigger
language plpgsql
as $$
begin
  if new.carrier_counterparty_id is null then
    return new;
  end if;

  if not exists (
    select 1
    from cargorun.counterparties counterparty
    where counterparty.organization_id = new.organization_id
      and counterparty.id = new.carrier_counterparty_id
      and counterparty.type = 'carrier'
      and counterparty.archived_at is null
      and counterparty.status not in ('archived', 'blocked')
  ) then
    raise exception using
      errcode = '23503',
      message = format(
        'orders.carrier_counterparty_id must reference an active carrier counterparty in organization %s',
        new.organization_id
      );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_carrier_counterparty_guard on cargorun.orders;

create trigger trg_orders_carrier_counterparty_guard
before insert or update of organization_id, carrier_counterparty_id
on cargorun.orders
for each row
execute function cargorun.enforce_order_carrier_counterparty_guard();

create table if not exists cargorun.counterparty_change_events (
  id uuid primary key,
  organization_id uuid not null references cargorun.organizations(id),
  counterparty_id uuid not null,
  actor_user_id uuid references cargorun.users(id),
  action text not null,
  changes jsonb not null default '{}',
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (action in (
    'created',
    'updated',
    'archived',
    'dedup_upserted',
    'carrier_blocked',
    'carrier_unblocked',
    'carrier_quality_recalculated',
    'carrier_correction_rule_added'
  )),
  check (jsonb_typeof(changes) = 'object'),
  check (jsonb_typeof(payload) = 'object')
);

alter table cargorun.counterparty_change_events
  drop constraint if exists counterparty_change_events_counterparty_org_fkey;

alter table cargorun.counterparty_change_events
  add constraint counterparty_change_events_counterparty_org_fkey
  foreign key (organization_id, counterparty_id)
  references cargorun.counterparties (organization_id, id)
  on delete cascade;

create index if not exists idx_counterparty_change_events_counterparty_created
  on cargorun.counterparty_change_events (organization_id, counterparty_id, created_at desc);

create index if not exists idx_counterparty_change_events_action_created
  on cargorun.counterparty_change_events (organization_id, action, created_at desc);
