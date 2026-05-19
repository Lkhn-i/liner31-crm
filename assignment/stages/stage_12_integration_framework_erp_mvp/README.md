# Этап 12. Интеграционный каркас и 1С/ERP MVP

## Цель

Заложить архитектуру обмена с 1С/ERP: настройки внешней системы, external ID mapping, очередь задач, журнал синхронизации, импорт мастер-данных и заявок, экспорт статусов и факта исполнения, повтор ошибок.

## Дерево изменений

- `code/apps/api/src/integrations`
  - Новый доменный узел этапа.
  - Владеет sync systems, mappings, tasks, logs, adapter contract и orchestration.
  - Публичный интерфейс: `IntegrationsStore`, `routeIntegrations`, `IntegrationAdapter`.
- `code/apps/api/src/master-data`
  - Остается владельцем автомобилей, прицепов и водителей.
  - Integrations использует только публичные `list/create/update` методы.
- `code/apps/api/src/tms`
  - Остается владельцем заявок, точек, назначений и статусов.
  - Integrations использует `createOrder`, `updateOrder`, `createAssignment`, `listOrders`, `getOrder`.
- `code/db/migrations`
  - Добавлена persistent-model миграция для Stage 12.
- `code/docs`
  - Добавлен документ по интеграционному MVP.

## Реализовано

- `SyncSystem`:
  - код, название, тип, транспорт, auth type, settings, статус;
  - tenant-scoped список и обновление настроек.
- External mappings:
  - системный внешний ID связан с внутренним объектом;
  - поддержаны `vehicle`, `trailer`, `driver`, `counterparty`, `order`.
- Queue:
  - import/export task в статусах `queued`, `running`, `success`, `partial_success`, `failed`;
  - attempts/maxAttempts;
  - payload/result/errors.
- Sync log:
  - запись успешных и ошибочных объектов;
  - `rowNumber`, `externalId`, `code`, `message`, payload.
- Импорт:
  - автомобили;
  - прицепы;
  - водители;
  - заявки;
  - контрагенты создаются при импорте заявки по `customerExternalId`.
- Экспорт:
  - статусы заявок;
  - фактическое исполнение по точкам и завершению.
- Retry:
  - повтор задачи с исходным или исправленным payload;
  - повтор успешных строк не создает дубли из-за mapping upsert.
- Adapter contract:
  - `FileIntegrationAdapter.pull`;
  - `FileIntegrationAdapter.push`;
  - контракт покрыт тестами.

## API

- `GET /api/v1/integrations/systems`
- `POST /api/v1/integrations/systems`
- `PATCH /api/v1/integrations/systems/:systemId`
- `POST /api/v1/integrations/systems/:systemId/import/vehicles`
- `POST /api/v1/integrations/systems/:systemId/import/trailers`
- `POST /api/v1/integrations/systems/:systemId/import/drivers`
- `POST /api/v1/integrations/systems/:systemId/import/orders`
- `POST /api/v1/integrations/systems/:systemId/export/order_statuses`
- `POST /api/v1/integrations/systems/:systemId/export/execution_facts`
- `GET /api/v1/integrations/tasks`
- `GET /api/v1/integrations/tasks/:taskId`
- `POST /api/v1/integrations/tasks/:taskId/run`
- `POST /api/v1/integrations/tasks/:taskId/retry`
- `GET /api/v1/integrations/logs`
- `GET /api/v1/integrations/mappings`

## Инварианты

- Интеграции не пишут напрямую в приватное состояние соседних модулей.
- Повторный импорт по тому же `externalId` обновляет объект.
- Ошибки видны на уровне строки/объекта.
- Экспорт статусов и факта использует external mapping заявки.
- Все данные синхронизации tenant-scoped.
- В первом MVP все операции требуют `integrations.manage`.

## Результат

Платформа может принять базовые данные из 1С/ERP, обновить их повторным импортом без дублей, импортировать заявку, экспортировать статус и факт исполнения наружу, показать ошибки синхронизации и повторить задачу после исправления payload.
