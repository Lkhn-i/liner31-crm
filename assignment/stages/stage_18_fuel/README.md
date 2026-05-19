# Этап 18. Топливо

## Цель

Реализовать fuel-domain как отдельный runtime-узел CargoRun: справочник АЗС, цены и скидки, топливные карты и лимиты, топливную политику, план заправок по маршруту, перестроение плана, фактические заправки, связь с датчиками уровня топлива, push при приближении к АЗС и отчетность plan-vs-fact.

## Дерево изменений

- `code/apps/api/src/fuel`
  - `types.ts`, `store.ts`, `routes.ts` для топливного runtime-контура.
- `code/apps/api/src/routes.ts`
  - Подключение `routeFuel` и версия API `stage_18_fuel_management`.
- `code/packages/shared/src/contracts.ts`
  - Права `fuel.read`, `fuel.manage`, `fuel.plan`, `fuel.cards`, `fuel.reports`.
- `code/apps/api/src/core/policy.ts`
  - Ролевые права для топливного контура.
- `code/db/seeds/0001_seed_core.sql`
  - Seed permissions для Fuel.
- `code/apps/api/test/fuel.test.ts`
  - Leaf/API тесты Stage 18.
- `code/apps/web/public`
  - Web shell-раздел "Топливный контур".
- `code/docs/FUEL_MANAGEMENT.md`
  - Модульный документ Fuel.
- `code/db/migrations/0020_fuel_management.sql`
  - Target PostgreSQL persistence model.

## Узел дерева

- `fuel`
  - Владеет справочником АЗС, ценовыми снапшотами, картами, политиками, планами заправок, фактами заправки, лимитными событиями, sensor snapshots, proximity push events и plan-fact отчетом.
  - Читает маршрут через `routing`, заявку и назначение через `tms`, машины/водителей через `master-data`, датчики через `tracking`, уведомления через `core`.
  - Создает финансовый расход категории `fuel` через публичный `FinanceStore.addExpense`.
  - Не владеет геометрией маршрута, заявкой, машиной, сырой телематикой или бухгалтерским ledger.

## Runtime API

- `GET /api/v1/fuel/stations`
- `POST /api/v1/fuel/stations`
- `PATCH /api/v1/fuel/stations/:stationId`
- `POST /api/v1/fuel/stations/:stationId/archive`
- `GET /api/v1/fuel/stations/:stationId/prices`
- `POST /api/v1/fuel/stations/:stationId/prices`
- `GET /api/v1/fuel/cards`
- `POST /api/v1/fuel/cards`
- `PATCH /api/v1/fuel/cards/:cardId`
- `POST /api/v1/fuel/cards/:cardId/block`
- `POST /api/v1/fuel/cards/:cardId/unblock`
- `POST /api/v1/fuel/cards/:cardId/archive`
- `GET /api/v1/fuel/policies`
- `POST /api/v1/fuel/policies`
- `PATCH /api/v1/fuel/policies/:policyId`
- `POST /api/v1/fuel/policies/:policyId/archive`
- `GET /api/v1/fuel/plans?orderId=...`
- `POST /api/v1/fuel/orders/:orderId/plans`
- `GET /api/v1/fuel/plans/:planId`
- `POST /api/v1/fuel/plans/:planId/rebuild`
- `GET /api/v1/fuel/plans/:planId/actual-refuels`
- `POST /api/v1/fuel/plans/:planId/actual-refuels`
- `GET /api/v1/fuel/transactions`
- `POST /api/v1/fuel/vehicles/:vehicleId/sensors/sync`
- `POST /api/v1/fuel/vehicles/:vehicleId/nearby-stations/check`
- `GET /api/v1/fuel/events`
- `GET /api/v1/fuel/reports/plan-fact`

## Инварианты

- План заправок всегда хранит `routeVersionId` из `routing`.
- Rebuild создает новый fuel plan revision и отменяет предыдущий план, а не перетирает историю.
- Цена, скидка и price id фиксируются в stop snapshot при планировании.
- Если требуемый объем выше лимита одной заправки, план разбивается на несколько stop'ов.
- Фактическая заправка сохраняет источник и `sourceTrust`; денежные факты создают finance expense категории `fuel`, sensor-only факты не создают бухгалтерский расход.
- Изменения лимитов, привязок и статуса топливной карты пишутся в core audit log.
- Лимиты карты и отклонения план-факт создают fuel events и core notification.
- Sensor snapshots интерпретируют tracking telemetry, не меняют raw telemetry и не дублируются при повторной синхронизации одного source point.
- Proximity push создается как fuel event и core notification.

## Результат

Stage 18 реализован как runtime subtree: API, store, права, seed permissions, web shell, SQL target schema, документация, navigation и тесты. Для маршрута строится план заправок, факт сравнивается с планом, превышение лимита создает событие, а отчет показывает plan-fact по топливу.
