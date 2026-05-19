# Этап 14. ЭДО, Диадок и трекинг оригиналов

## Цель

Автоматизировать документооборот с контрагентами: подключение Диадок, отправка документа в ЭДО, получение статусов оператора, внутренний статус документа и трекинг бумажных оригиналов через Почту России и СДЭК.

## Формат этапа

Этап выполнен как runtime-расширение узла `documents`: добавлены provider adapters, in-memory store contracts, HTTP routes, SQL-модель, web shell и acceptance tests.

## Дерево изменений

- `code/apps/api/src/documents`
  - Владеет ЭДО-соединениями, отправками, событиями ЭДО, отправлениями оригиналов и историей трекинга.
  - Публичный интерфейс этапа: `DocumentsStore`, `routeDocuments`, `EdoAdapter`, `ParcelAdapter`.
- `code/apps/api/src/tms`
  - Не хранит ЭДО и отправления оригиналов.
  - Используется только как источник заявки и tenant-boundary проверки.
- `code/apps/api/src/core`
  - Владеет файлами, пользователями и credentials reference pattern.
- `code/db`
  - Фиксирует persistent-модель `0016_documents_edi_originals.sql`.
- `code/docs`
  - Хранит описание контрактов Stage 14.
- `code/apps/web`
  - Дает простой ручной сценарий: логин, заявка, документ, Диадок, оригинал.

## Runtime Interfaces

### EDI Connections

- `GET /api/v1/documents/edo/connections`
- `POST /api/v1/documents/edo/connections`
- `POST /api/v1/documents/edo/connections/:connectionId/test`

Первый provider: `diadoc`.

### EDI Send And Status

- `GET /api/v1/documents/:documentId/edo`
- `POST /api/v1/documents/:documentId/edo/send`
- `POST /api/v1/documents/:documentId/edo/status`
- `GET /api/v1/documents/:documentId/edo/history`

Provider statuses маппятся во внутренние статусы:

- `queued`, `sent`, `delivered` -> `sent`
- `signed` -> `signed`
- `rejected`, `failed` -> `rejected`

### Original Delivery Tracking

- `GET /api/v1/documents/orders/:orderId/originals`
- `GET /api/v1/documents/:documentId/originals`
- `POST /api/v1/documents/:documentId/originals`
- `POST /api/v1/documents/originals/:deliveryId/refresh`
- `GET /api/v1/documents/originals/:deliveryId/history`

Providers: `russian_post`, `cdek`.

## Acceptance

- Диадок-соединение создается и проверяется через sandbox adapter.
- Документ отправляется в ЭДО и хранит provider document id.
- Статус оператора маппится во внутренний статус документа.
- Повторная отправка с тем же idempotency key не создает дубль.
- Трек-номер оригинала показывает историю статусов.
- Плановая дата доставки оригинала сохраняется.
- Ошибка провайдера сохраняется в send/delivery и видна пользователю.

## Проверки

- `node --test code/apps/api/test/documents.test.ts`
- `npm --prefix code/apps/api test`
