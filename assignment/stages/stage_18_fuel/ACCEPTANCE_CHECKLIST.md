# Acceptance Checklist

- [x] Добавлен stage-узел `stage_18_fuel`.
- [x] Добавлен runtime-узел `code/apps/api/src/fuel` с `types.ts`, `store.ts`, `routes.ts`.
- [x] `src/routes.ts` подключает `routeFuel`, а `/api/v1/version` отражает `stage_18_fuel_management`.
- [x] Реализован справочник АЗС.
- [x] Реализованы цены топлива и скидки.
- [x] Реализованы топливные карты и лимиты.
- [x] Реализованы lifecycle-операции карт: update, block, unblock, archive.
- [x] Изменения лимитов топливных карт пишутся в core audit log.
- [x] Реализована топливная политика.
- [x] Реализованы lifecycle-операции АЗС и политик: update/archive.
- [x] Реализовано построение плана заправок по маршруту заявки.
- [x] План разбивается на несколько stop'ов, если объем выше лимита одной заправки.
- [x] Реализовано перестроение топливного плана с новой revision.
- [x] Реализована фиксация фактической заправки и создание finance expense.
- [x] Реализован `FuelTransaction API`: список фактических заправок по plan/order/vehicle/source.
- [x] Фактические заправки учитывают `source` и `sourceTrust`; sensor-only факты не создают finance expense.
- [x] Реализована связь с датчиками уровня топлива через tracking telemetry.
- [x] Sensor sync идемпотентен по source telemetry point.
- [x] Реализованы лимитные события по политике, карте и plan-fact отклонениям.
- [x] Реализован proximity push рядом с АЗС через fuel event и core notification.
- [x] Реализован отчет plan-fact по топливу.
- [x] Добавлены права `fuel.read`, `fuel.manage`, `fuel.plan`, `fuel.cards`, `fuel.reports`.
- [x] Добавлен web shell-раздел "Топливный контур".
- [x] Добавлена migration `code/db/migrations/0020_fuel_management.sql`.
- [x] Добавлен модульный документ `code/docs/FUEL_MANAGEMENT.md`.
- [x] Обновлены `code/db/index.md`, `code/docs/index.md`, `code/README.md`, API tree index и корневой `index.md`.
- [x] Добавлены API-тесты `code/apps/api/test/fuel.test.ts`.

## Проверки

- [x] `node --test apps/api/test/fuel.test.ts`
- [x] `node --test apps/api/test/fuel.test.ts apps/api/test/fuel-routes.test.ts`
- [x] `node --test apps/api/test/fuel.test.ts apps/api/test/planning.test.ts apps/api/test/tracking.test.ts`
- [x] `node --check public/app.js`
- [x] `npm run lint`
- [x] `npm test`
- [x] `npm run migrate:list`
- [x] HTTP smoke на локальном стенде
- [x] Web shell smoke на локальном стенде

## Ограничения текущего runtime

- [x] Store пока in-memory, как и предыдущие этапы skeleton-платформы.
- [x] SQL migration фиксирует target persistence для будущей PostgreSQL-реализации.
- [x] Реальные провайдеры топливных карт пока не подключены; факты поддерживаются manual/fuel_card/sensor источниками внутри локального runtime.
