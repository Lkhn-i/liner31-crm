# Project Tree

## Context

- Project / repo: будущая платформа логистики класса CARGO.RUN.
- Goal of this map: зафиксировать границы модулей до старта разработки.
- Scope: MVP и расширяемая архитектура для следующих релизов.
- Existing or target tree: target tree, потому что кодовая база еще не создана.

## Root

- Mission: автоматизировать перевозки транспортной компании от заявки до контроля исполнения, документов, финансов и интеграций.
- Entry points:
  - Web UI для логистов, администраторов, бухгалтерии, руководства.
  - Mobile API и приложение водителя.
  - External API для 1С/ERP/партнерских систем.
  - Telemetry ingest для координат и датчиков.
  - Background jobs для отчетов, документов, интеграций и расчетов.
- Global invariants:
  - Данные одной организации не доступны другой организации.
  - Все критичные изменения пишутся в audit log.
  - Интеграции идемпотентны и имеют журнал синхронизации.
  - Сырые данные внешних систем не смешиваются с нормализованными доменными данными.
  - Любой расчет денег, маршрута, ETA или статуса имеет входные параметры и версию алгоритма.
- Global checks:
  - API tests по ролям и tenant isolation.
  - Unit tests для state machines.
  - Contract tests для интеграций.
  - Load tests для telemetry ingest и отчетов.
  - E2E tests основных сценариев: заявка -> маршрут -> водитель -> факт -> документы.

## Trunks

### Core Platform

- Owns: auth, users, roles, organizations, files, audit, notifications, feature flags.
- Boundary: не содержит бизнес-логику перевозок.
- Public interfaces: Auth API, Users API, Organizations API, Files API, Notifications API, Audit API.
- Allowed dependencies: database, object storage, queue, email/push/SMS providers.
- Invariants:
  - Все запросы выполняются в контексте организации.
  - Права проверяются на backend.
  - Секреты не возвращаются в API.
- Checks:
  - Tenant isolation.
  - RBAC tests.
  - Audit tests.

### Operations / TMS

- Owns: заявки, точки, грузы, назначения, статусы рейса, комментарии, история.
- Boundary: не парсит форматы 1С, не принимает raw telemetry, не подписывает юридические документы.
- Public interfaces: Orders API, OrderPoints API, Assignments API, OrderStatus API.
- Allowed dependencies: Core, Master Data, Routing, Documents, Execution.
- Invariants:
  - Заявка меняет статусы только по разрешенным переходам.
  - Завершенная заявка корректируется только через специальную операцию.
  - Назначение ТС/водителя проверяет доступность.
- Checks:
  - State machine tests.
  - Availability tests.
  - E2E order lifecycle.

### Master Data

- Owns: автомобили, прицепы, водители, контрагенты, адреса, геозоны, трекеры, справочники.
- Boundary: не владеет заявками и не отправляет данные во внешние системы.
- Public interfaces: CRUD APIs, Search API, Import/Export API.
- Allowed dependencies: Core, Geodata, Integration mapping.
- Invariants:
  - Справочники архивируются, а не удаляются физически, если на них есть ссылки.
  - Внешние ID хранятся отдельно от бизнес-полей.
- Checks:
  - CRUD tests.
  - Import validation tests.
  - Archive tests.

### Routing and Geodata

- Owns: геокодирование, маршруты, геозоны, расстояния, плановое время, платные дороги в будущих релизах.
- Boundary: не назначает транспорт и не меняет заявку напрямую.
- Public interfaces: Geocode API, Route API, Geofence API.
- Allowed dependencies: Master Data, external geocoder/routing adapters.
- Invariants:
  - Маршрут версионируется.
  - Ручная правка не уничтожает исходный расчет.
  - Низкая уверенность геокодинга требует подтверждения.
- Checks:
  - Geocode tests.
  - Route version tests.
  - Geofence tests.

### Tracking and Execution

- Owns: координаты, треки, датчики, план-факт, ETA, отклонения, инциденты.
- Boundary: не хранит бизнес-стоимость заявки и не управляет документами.
- Public interfaces: Telemetry Ingest API, Track API, Execution API, Incident API.
- Allowed dependencies: Master Data, Routing, TMS, Notifications.
- Invariants:
  - Raw telemetry отделена от normalized telemetry.
  - Повторные точки не создают дублей.
  - Инцидент имеет источник и объяснимую причину.
- Checks:
  - Idempotency tests.
  - Load tests.
  - Incident tests.

### Mobile

- Owns: водительские сценарии, мобильные координаты, фото документов, push, offline queue.
- Boundary: не содержит отдельную бизнес-логику статусов; использует backend state machine.
- Public interfaces: Mobile Driver API, Mobile Location API, Push registration API.
- Allowed dependencies: Core, TMS, Tracking, Documents, Chat.
- Invariants:
  - Водитель видит только свои рейсы.
  - Офлайн-действия синхронизируются идемпотентно.
- Checks:
  - Mobile API tests.
  - Offline queue tests.
  - Permission tests.

### Documents and Finance

- Owns: шаблоны, документы, счета, акты, расходы, доходы, дебиторка.
- Boundary: не отправляет юридически значимые документы напрямую без EDI layer.
- Public interfaces: Document API, Template API, Invoice API, Expense API, Receivables API.
- Allowed dependencies: TMS, Master Data, Files, EDI, ERP integrations.
- Invariants:
  - Финансовые расчеты версионируются.
  - Подписанный/зафиксированный файл не перезаписывается.
- Checks:
  - Money calculation tests.
  - Document generation tests.
  - File permission tests.

### Integrations

- Owns: 1С/ERP, telemetry providers, EDI providers, parcel tracking, marketplaces, sync jobs, external mappings.
- Boundary: не реализует доменные правила вместо доменных сервисов.
- Public interfaces: Integration Settings API, Sync Job API, Adapter contracts, Webhooks.
- Allowed dependencies: Core, domain services, queues, secrets storage.
- Invariants:
  - Все внешние операции идемпотентны.
  - Ошибки интеграций видны пользователю и разработчику.
  - Secrets маскируются.
- Checks:
  - Contract tests.
  - Retry tests.
  - Sync log tests.

### Analytics and Admin

- Owns: отчеты, dashboard, биллинг, поддержка, системные логи, обучение.
- Boundary: отчеты не должны перегружать OLTP-запросы.
- Public interfaces: Reports API, Export API, Billing API, Support API, Admin Logs API.
- Allowed dependencies: read models, queues, all domain modules through read interfaces.
- Invariants:
  - Отчет фиксирует параметры запуска.
  - Тарифные ограничения проверяются на backend.
- Checks:
  - Report calculation tests.
  - Async report tests.
  - Billing permission tests.

## Branches and Leaves

### Order Lifecycle

- Type: branch.
- Parent: Operations / TMS.
- Responsibility: lifecycle заявки от черновика до завершения.
- Boundary: не владеет маршрутизацией и телематикой.
- Public interface: create, update, start, cancel, complete, returnToDraft.
- Depends on: Core, Master Data, Routing.
- Used by: Web UI, Mobile, Integrations, Reports.
- Invariants:
  - Статусы меняются только по разрешенным переходам.
  - Назначенный водитель и ТС должны быть доступны.
- Checks:
  - State transition tests.

### Telemetry Ingest

- Type: leaf.
- Parent: Tracking and Execution.
- Responsibility: прием точек и датчиков.
- Boundary: не рассчитывает бизнес-инциденты.
- Public interface: ingest point, ingest batch, get ingest status.
- Depends on: Core, Master Data, Integration settings.
- Used by: Execution Control, Fuel, Reports.
- Invariants:
  - Дедупликация по source, external point id/time/vehicle.
  - UTC для времени хранения.
- Checks:
  - Idempotency and load tests.

### Driver Mobile Flow

- Type: branch.
- Parent: Mobile.
- Responsibility: рейсы водителя, статусы, документы, координаты.
- Boundary: не хранит отдельную копию заявки.
- Public interface: assigned orders, set status, upload document, send location.
- Depends on: TMS, Tracking, Documents.
- Used by: водительское приложение.
- Invariants:
  - Водитель видит только назначенные рейсы.
  - Статус из mobile проходит через backend state machine.
- Checks:
  - Mobile permission and E2E tests.

### ERP Sync

- Type: branch.
- Parent: Integrations.
- Responsibility: импорт/экспорт справочников, заявок, статусов и факта.
- Boundary: не пишет напрямую в таблицы домена.
- Public interface: import batch, export batch, job status, retry.
- Depends on: TMS, Master Data, Documents.
- Used by: 1С/ERP adapters.
- Invariants:
  - External ID mapping обязателен.
  - Повтор пакета не создает дублей.
- Checks:
  - Contract and retry tests.

## Risks / Smells

- Попытка делать все модули одновременно.
- Прямая запись интеграций в доменные таблицы без доменных сервисов.
- Смешивание статусов заявки, статусов водителя и статусов ЭДО.
- Отсутствие версии маршрута и расчета ETA.
- Отсутствие tenant isolation в отчетах и файлах.
- Хранение telemetry в обычных таблицах без партиционирования при большом объеме.

## Intended Edit Scope

- Lowest safe node: stage 0 documentation package.
- Siblings affected: none, код пока не создается.
- Upward propagation needed: `assignment/CARGORUN_DEVELOPMENT_TZ.md` остается master-ТЗ, текущая папка является детализацией этапа 0.
