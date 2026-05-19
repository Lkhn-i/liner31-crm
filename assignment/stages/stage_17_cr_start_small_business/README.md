# Этап 17. CR Start для малого бизнеса

## Цель

Реализовать упрощенный runtime-контур для небольших транспортных компаний: self-service onboarding, быстрый запуск без интеграций, минимальные справочники, заявка в первый день, документ одним действием, простая финансовая панель, trial/тарифные лимиты, сохраненные адреса и рекомендации обратной загрузки.

## Дерево изменений

- `stage_17_cr_start_small_business`
  - Stage-артефакты, scope и acceptance текущего прохода.
- `code/apps/api/src/start`
  - Новый runtime-узел `types.ts`, `store.ts`, `routes.ts` для CR Start orchestration.
- `code/apps/api/src/routes.ts`
  - Подключение `routeStart` и обновление версии API до `stage_17_cr_start_small_business`.
- `code/packages/shared/src/contracts.ts`
  - Права `start.read` и `start.manage`.
- `code/apps/api/src/core/policy.ts`
  - Ролевые наборы прав для CR Start.
- `code/db/seeds/0001_seed_core.sql`
  - Seed permissions для `start.read` и `start.manage`.
- `code/apps/api/test/start.test.ts`
  - Проверки onboarding, лимитов, первого заказа, one-click документа, finance panel и return loads.
- `code/apps/web/public`
  - Операционный demo-раздел "Быстрый старт" в web shell.
- `code/docs/CR_START_SMALL_BUSINESS.md`
  - Модульный документ с ownership, API, SQL model, invariants и текущим статусом.
- `code/db/migrations/0019_cr_start_small_business.sql`
  - Целевая PostgreSQL-схема для tariff limits, onboarding, saved addresses, one-click document jobs, finance snapshots и return-load recommendations.

## Границы узла

- `start`
  - Владеет только orchestration/read-model слоем малого бизнеса.
  - Хранит in-memory trial workspace, usage counters, saved addresses и прогресс первого дня.
  - Оркестрирует создание минимальных master-data сущностей, первой заявки, документа и финансового read model через публичные store-методы соседних узлов.
  - Не становится источником истины для `orders`, `documents`, `invoices`, `vehicles`, `drivers`, `counterparties`, `addresses` или `planning recommendations`.
- `master-data`
  - Остается владельцем транспорта, водителей, контрагентов и канонических адресов.
- `tms`
  - Остается владельцем заявок, точек и назначений.
- `documents`
  - Остается владельцем шаблонов и сгенерированных документов.
- `finance`
  - Остается владельцем счетов, оплат, дебиторки и финансовой истории.
- `routing`
  - Остается владельцем геокодирования и адресных подсказок.

## Runtime API

- `POST /api/v1/start/onboarding` - создать организацию, администратора, trial workspace и вернуть auth session.
- `GET /api/v1/start/workspace` - получить trial/tariff состояние, usage и completion progress.
- `GET /api/v1/start/limits` - получить лимиты текущего плана и фактическое usage.
- `GET /api/v1/start/features/:feature/check` - проверить доступность функции по plan entitlements.
- `POST /api/v1/start/quick-setup` - создать минимальные vehicle/driver/customer/address defaults.
- `POST /api/v1/start/first-order` - создать первую заявку без настройки интеграций.
- `POST /api/v1/start/orders/:orderId/document` - создать документ по заявке одним действием и, при необходимости, счет.
- `GET /api/v1/start/finance-dashboard` - получить простую финансовую панель по заявкам организации.
- `GET /api/v1/start/addresses/suggest?query=...` - объединить сохраненные адреса и routing suggestions.
- `GET /api/v1/start/addresses` - список сохраненных адресов.
- `POST /api/v1/start/addresses` - сохранить адрес в CR Start.
- `GET /api/v1/start/orders/:orderId/return-loads` - получить простые рекомендации обратной загрузки.

## Trial Limits

Начальный in-memory plan model:

- `trial`: 3 заявки, 2 ТС, 5 документов, 10 сохраненных адресов, интеграции выключены, advanced planning выключен.
- `starter`: 50 заявок, 10 ТС, 100 документов, 50 сохраненных адресов, интеграции выключены, advanced planning включен.
- `growth`: 500 заявок, 100 ТС, 1000 документов, 300 сохраненных адресов, интеграции и advanced planning включены.

## SQL Model

Migration `0019_cr_start_small_business.sql` добавляет Stage 17 target tables:

- `cr_start_tariff_plans`
- `cr_start_organization_tariffs`
- `cr_start_quick_start_profiles`
- `cr_start_onboarding_sessions`
- `cr_start_onboarding_steps`
- `cr_start_usage_counters`
- `cr_start_saved_addresses`
- `cr_start_address_suggestion_cache`
- `cr_start_one_click_document_jobs`
- `cr_start_finance_panel_snapshots`
- `cr_start_return_load_recommendations`
- `cr_start_return_load_actions`

## Инварианты

- Новый клиент может создать первую заявку без настройки интеграций.
- Trial лимиты применяются внутри `start` entrypoint перед созданием заказа, документа и сохраненного адреса.
- One-click document не дублирует ownership `documents` и `finance`.
- Finance panel является read model и рассчитывается из публичных finance/TMS данных.
- Return-load recommendations остаются advisory и не создают assignment автоматически.
- Cross-module взаимодействие идет только через публичные методы соседних store.

## Результат текущего прохода

Этап 17 переведен из target-контура в рабочий runtime subtree: добавлены API, store, права, seed permissions, web shell, SQL target model, документация, navigation и тесты. Малый перевозчик может пройти onboarding, создать первую заявку, получить документ одним кликом, увидеть финансовую панель, сохранить адрес и получить простые обратные загрузки.
