# API App Index

API приложение - основной runtime-узел бизнес-логики Liner31 CRM.

## Входы

- [Source Tree](src/index.md)
- [Tests](test/)
- [package.json](package.json)

## Runtime Entry Points

- `src/index.ts` - запуск HTTP-сервера.
- `src/routes.ts` - корневой router-composition node: health/version и подключение доменных route-модулей.
- `GET /api/v1/client/contract` - public API contract for web/mobile/desktop clients.
- `src/config.ts` - локальная конфигурация.
- `src/http.ts` - HTTP helpers.
- `src/logger.ts` - logging helpers.
- [Auth And Sessions](../../docs/AUTH_SESSIONS.md) - LAN auth/session rules for web, desktop and mobile.

## Domain Nodes

- `src/core` - организации, пользователи, роли, сессии, файлы, аудит, уведомления.
- `src/master-data` - справочники ТС, водителей, контрагентов.
- `src/tms` - заявки, точки, назначения, статусы, комментарии.
- `src/routing` - геокодинг, маршруты, версии маршрутов, геозоны.
- `src/tracking` - трекеры, телематика, промышленные provider connections, sensors, logs, diagnostics.
- `src/execution-control` - события исполнения, ETA, инциденты.
- `src/planning` - доска планирования, доступность ТС, сервисные окна, пересменки, комментарии и рекомендации следующего рейса.
- `src/start` - CR Start: onboarding малого бизнеса, trial limits, быстрый запуск, первая заявка, one-click document, saved addresses, finance panel и обратные загрузки.
- `src/fuel` - АЗС, цены, топливные карты, политики, план заправок, факт, датчики, лимиты, proximity push и план-факт отчет.
- `src/mobile-driver` - водительский контур, статусы, координаты, фото, чат, push.
- `src/documents` - шаблоны, документы заявки, вложения, email logs, Диадок/ЭДО, трекинг оригиналов, ЭТрН и юридическая подпись.
- `src/finance` - цена, расходы, доходы, счета, акты, оплаты, дебиторка, экспорт.
- `src/reports` - управленческие отчеты, Excel export, report jobs.
- `src/integrations` - SyncSystem, external mappings, sync tasks, ERP import/export.

## Правила изменений

- Новый business capability добавляется как отдельный `src/<domain>` узел с `types.ts`, `store.ts`, `routes.ts` и тестом.
- `src/routes.ts` не должен содержать business handlers. Он только подключает route-модули.
- Domain store может зависеть от соседнего domain store только через публичный класс/метод и constructor dependency.
- Tests создают изолированные store-инстансы, чтобы не зависеть от singleton state.
- Если меняется публичная ручка для клиента, обновляется `packages/shared/src/api-contract.ts` и [API Contract](../../docs/API_CONTRACT.md).
