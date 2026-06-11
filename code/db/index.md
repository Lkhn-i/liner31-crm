# Database Index

Целевая PostgreSQL-схема проекта. Stage 3 использует этот узел как источник миграций и seed-данных для офисного Docker Compose сервера.

## Migrations

- `0001_core.sql` - organizations, users, roles, permissions, audit logs.
- `0002_master_data_tms.sql` - vehicles, trailers, drivers, counterparties, orders, points, assignments.
- `0003_tracking_integrations.sql` - tracking and integration base schema.
- `0004_core_platform.sql` - core platform extensions.
- `0005_master_data.sql` - master data extensions.
- `0006_tms_orders.sql` - order history/comments and TMS extensions.
- `0007_routing_geodata.sql` - routing, geocoding, route versions, geofences.
- `0008_tracking_telematics.sql` - trackers, telemetry points, diagnostics.
- `0009_execution_control.sql` - execution events, ETA, incidents.
- `0010_mobile_driver.sql` - mobile driver statuses, documents, chat, push.
- `0011_documents_basic.sql` - templates, order documents, email logs.
- `0012_finance_basic.sql` - price changes, finance items, invoices, acts, payments.
- `0013_reports_basic.sql` - report jobs and export audit rows.
- `0014_integrations_erp_mvp.sql` - sync systems, external mappings, integration jobs and sync logs.
- `0015_tracking_industrial_integrations.sql` - monitoring provider connections, tracker sensors, tracker logs and Stage 13 tracking extensions.
- `0016_documents_edi_originals.sql` - Диадок connections, EDO sends/status events, Почта России/СДЭК tracking of original documents.
- `0017_etrn_legal_signature.sql` - ЭТрН, сертификаты, CAdES signatures, signed locks and Astral EPD/GIS EPD operator sends.
- `0018_planning_advanced.sql` - planning boards by city/vehicle, availability blocks, service windows, shift handovers, vehicle comments, realtime board revisions/events and next-trip recommendations.
- `0019_cr_start_small_business.sql` - CR Start onboarding, quick-start profiles, tariff limits, saved addresses, one-click document jobs, finance panel snapshots and simple return-load recommendations.
- `0020_fuel_management.sql` - fuel stations, price/discount snapshots, fuel cards and limits, fuel policy, route fueling plans/rebuilds, actual refuels, sensor reconciliation, proximity alerts and plan-fact reports.
- `0021_runtime_snapshots.sql` - PostgreSQL-backed runtime snapshots for core, master-data, TMS, cross-domain runtime state and report jobs while normalized repositories are introduced gradually.
- `0022_carrier_profiles.sql` - canonical counterparty/carrier identity hardening: `carrier_profile`, active dedup guards by natural/external keys, TMS `orders.carrier_counterparty_id` FK and `counterparty_change_events` history.

## Seeds

- `seeds/0001_seed_core.sql` - базовые permissions.

## Init and Verification

- `init/00-apply-sql.sh` - первый старт пустого PostgreSQL volume применяет все миграции и seed-файлы.
- `npm run db:verify` - проверяет номера миграций, непустые SQL-файлы, seed idempotency и обязательные permissions.
- `npm run migrate:list` - печатает список migration/seed assets для ручной проверки.

## Rules

- Новая миграция добавляется монотонно: следующий номер, имя stage/domain.
- Миграция должна отражать ownership domain, а не смешивать unrelated tables.
- Для tenant-scoped бизнес-таблиц нужен `organization_id`, если таблица не является глобальным справочником.
- Runtime store migration в PostgreSQL должен использовать эти SQL-контракты, а не создавать параллельную схему внутри API-модулей.
