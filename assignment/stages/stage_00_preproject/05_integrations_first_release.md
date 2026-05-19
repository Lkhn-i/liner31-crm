# 05. Integrations First Release

## Принцип первого релиза

В первом релизе нужно реализовать не все интеграции из исследования, а интеграционный фундамент:

- настройки внешних систем;
- external ID mapping;
- import/export jobs;
- sync log;
- retry;
- пользовательские ошибки;
- защищенное хранение credentials;
- contract tests.

После этого можно подключать реальные провайдеры без переписывания домена.

## Интеграции MVP

### 1. ERP/1С adapter skeleton

Статус: обязательно для MVP как каркас.

Направления:

- ERP -> Platform:
  - автомобили;
  - прицепы;
  - водители;
  - контрагенты;
  - заявки.
- Platform -> ERP:
  - статусы заявок;
  - фактические времена;
  - факт прибытия/выезда;
  - документы/ссылки на документы, если согласовано;
  - финансовые статусы в базовом виде.

MVP-реализация:

- REST API или файловый импорт JSON/CSV/XLSX.
- Поддержать `externalSystemId`.
- Поддержать `externalId`.
- Поддержать idempotency key.
- Поддержать ручной retry.

Не делать в MVP:

- готовые обработки под все конфигурации 1С;
- сложные обмены с SAP;
- двустороннюю синхронизацию всех финансовых документов.

### 2. Excel import/export

Статус: обязательно для MVP.

Назначение:

- быстрый запуск без 1С;
- массовая загрузка справочников;
- загрузка заявок;
- экспорт отчетов.

Объекты:

- автомобили;
- водители;
- прицепы;
- контрагенты;
- адреса;
- заявки;
- отчеты.

Требования:

- ошибки по строкам;
- preview перед импортом;
- частичный импорт;
- шаблон файла для скачивания;
- защита от дублей.

### 3. Geocoder/Routing provider

Статус: обязательно для MVP.

Минимум:

- один геокодер;
- один route provider;
- adapter interface;
- сохранение версии расчета.

Отложить:

- собственный routing engine;
- все грузовые ограничения;
- сложный Платон и платные дороги.

### 4. Mobile push

Статус: обязательно для MVP.

Минимум:

- регистрация устройства;
- push о назначенном рейсе;
- push об изменении заявки;
- push о сообщении;
- push о проблеме.

Провайдер:

- Firebase или другой выбранный провайдер.
- HMS/WhatsApp/Telegram не включать как обязательные без подтверждения бизнес-сценария.

### 5. Email

Статус: обязательно для MVP.

Сценарии:

- восстановление пароля;
- приглашение пользователя;
- отправка документа;
- уведомления по настройке.

Требования:

- шаблоны писем;
- журнал отправки;
- retry;
- bounce/error status, если провайдер поддерживает.

### 6. Pilot monitoring adapter

Статус: обязательно для MVP, но можно начать с mock/pilot.

Варианты:

- mobile coordinates only;
- mock provider для разработки;
- один реальный провайдер по первому клиенту.

Что принимать:

- vehicle external id;
- timestamp;
- lat/lon;
- speed;
- heading;
- accuracy;
- optional sensor values.

Что хранить:

- raw message;
- normalized track point;
- source;
- processing status.

## Интеграции релиза 2

### 1. Wialon или приоритетный GPS/ГЛОНАСС провайдер

Причина:

- подтвержденная связка в исследовании;
- типовой запрос транспортных компаний.

Требования:

- получение координат;
- получение датчиков, если API позволяет;
- статус подключения;
- диагностика.

### 2. EGTS/relay

Причина:

- подтвержденный сценарий ретрансляции координат.

Требования:

- создание relay endpoint;
- ключ подключения;
- привязка ТС;
- логи приема;
- проверка подключения.

### 3. Контур.Диадок

Причина:

- подтвержденный ЭДО-контур.

Требования:

- подключение организации;
- отправка документов;
- получение статусов;
- mapping внутренних и внешних статусов.

### 4. Почта России/СДЭК

Причина:

- подтвержденный трекинг оригиналов.

Требования:

- настройка credentials;
- трек-номер в заявке/документе;
- текущий статус;
- история статусов;
- плановая дата доставки.

## Интеграции релиза 3+

- Астрал.Платформа / ЭТрН.
- CADES-подпись.
- ATI.SU.
- Атракс.
- Логинет.
- Топливные карты.
- Дополнительные провайдеры мониторинга:
  - AXENTA;
  - ГдеМои;
  - Fort Monitor;
  - Автограф;
  - Omnicomm;
  - КАМАЗ ITIS;
  - Scania;
  - Gelios;
  - Mercedes FleetBoard;
  - Volvo;
  - GlonassSoft;
  - TrustTrack.

## SyncSystem data model draft

`SyncSystem`:

- `id`.
- `organizationId`.
- `name`.
- `type`: `erp`, `monitoring`, `edi`, `parcel`, `marketplace`, `email`, `push`, `geocoder`.
- `provider`.
- `status`: `draft`, `active`, `paused`, `error`.
- `settings`.
- `secretsRef`.
- `createdAt`.
- `updatedAt`.

`ExternalMapping`:

- `id`.
- `organizationId`.
- `syncSystemId`.
- `entityType`.
- `entityId`.
- `externalId`.
- `externalPayloadHash`.
- `createdAt`.
- `updatedAt`.

`IntegrationJob`:

- `id`.
- `organizationId`.
- `syncSystemId`.
- `direction`: `inbound`, `outbound`.
- `operation`.
- `status`.
- `recordsTotal`.
- `recordsSuccess`.
- `recordsFailed`.
- `startedAt`.
- `finishedAt`.
- `errorSummary`.

## Integration API draft

Inbound:

- `POST /api/v1/integrations/{syncSystemId}/orders/import`
- `POST /api/v1/integrations/{syncSystemId}/vehicles/import`
- `POST /api/v1/integrations/{syncSystemId}/drivers/import`
- `POST /api/v1/integrations/{syncSystemId}/trailers/import`
- `GET /api/v1/integration-jobs/{jobId}`

Outbound:

- `GET /api/v1/integrations/{syncSystemId}/orders/changes`
- `POST /api/v1/integrations/{syncSystemId}/orders/{externalId}/confirm`
- `GET /api/v1/integrations/{syncSystemId}/documents/changes`

Telemetry:

- `POST /api/v1/telemetry/{syncSystemId}/points`
- `POST /api/v1/telemetry/{syncSystemId}/points/batch`

## Общие правила ошибок

Каждая ошибка интеграции должна иметь:

- `code`;
- `message`;
- `details`;
- `recordExternalId`;
- `retryable`;
- `technicalDetails` только для админов/разработчиков;
- `createdAt`.

## Идемпотентность

Правила:

- Для import использовать `externalSystemId + externalId + entityType`.
- Для mobile/offline использовать `clientActionId`.
- Для telemetry использовать provider point id, если есть; иначе hash по source, vehicle, timestamp, lat, lon.
- Для EDI/parcel использовать external document id/tracking number.

## Безопасность интеграций

- API keys хранить только в secrets storage.
- В UI показывать только маскированные значения.
- Логи не должны содержать пароли, токены, сертификаты.
- Webhooks должны иметь подпись или token.
- Integration user не должен иметь доступ к web UI.
