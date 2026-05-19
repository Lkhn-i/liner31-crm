# Acceptance Checklist

- [x] Добавлен stage-узел `stage_17_cr_start_small_business`.
- [x] Добавлен runtime-узел `code/apps/api/src/start` с `types.ts`, `store.ts`, `routes.ts`.
- [x] `src/routes.ts` подключает `routeStart`, а `/api/v1/version` отражает `stage_17_cr_start_small_business`.
- [x] Реализован self-service onboarding: организация, admin user, auth session и trial workspace.
- [x] Реализованы trial/tariff limits и usage counters для заказов, документов и сохраненных адресов.
- [x] Реализован быстрый старт с минимальными vehicle/driver/customer/address defaults.
- [x] Реализовано создание первой заявки без настройки интеграций.
- [x] Реализован one-click document по заявке с опциональным счетом.
- [x] Реализована простая finance dashboard по заказам организации.
- [x] Реализованы сохраненные адреса и подсказки адресов через routing boundary.
- [x] Реализованы упрощенные рекомендации обратной загрузки без мутации planning/TMS.
- [x] Добавлены права `start.read` и `start.manage` в shared contracts, policy и seed permissions.
- [x] Добавлен web shell-раздел "Быстрый старт" с действиями onboarding, first order, document, addresses, return loads и finance.
- [x] Добавлена migration `code/db/migrations/0019_cr_start_small_business.sql`.
- [x] В SQL описаны tariff plans, organization tariffs, usage counters, onboarding, saved addresses, one-click jobs, finance snapshots и return-load recommendations.
- [x] Добавлен модульный документ `code/docs/CR_START_SMALL_BUSINESS.md`.
- [x] Обновлены `code/db/index.md`, `code/docs/index.md`, `code/README.md`, API tree index и корневой `index.md`.
- [x] Добавлены API-тесты `code/apps/api/test/start.test.ts`.

## Проверки

- [x] `node --test apps/api/test/start.test.ts`
- [x] `node --test apps/api/test/start.test.ts apps/api/test/planning.test.ts`
- [x] `node --check public/app.js`
- [x] `npm run lint`
- [x] `npm test`
- [x] `npm run migrate:list`
- [x] HTTP smoke на локальном стенде
- [x] Web shell smoke на локальном стенде

## Ограничения текущего runtime

- [x] Store пока in-memory, как и предыдущие этапы skeleton-платформы.
- [x] SQL migration фиксирует target persistence для будущей PostgreSQL-реализации.
- [x] Trial лимиты проверяются на `/api/v1/start/*` entrypoints; Stage 22 уже добавил shared module entitlement guard, но Start-specific usage quotas все еще остаются внутри `start/*`.
