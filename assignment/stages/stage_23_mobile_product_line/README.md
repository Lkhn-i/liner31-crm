# Этап 23. Mobile Product Line: Driver Hardening + Logist + Manager

## Цель

Зафиксировать Stage 23 как отдельную mobile product line платформы CargoRun: `driver hardening`, `mobile logist`, `mobile manager`, а также общие mobile RBAC / device / session инварианты.

В текущем проходе Stage 23 доведен до рабочего runtime-состояния: меняются `apps/api`, `apps/mobile`, тесты и stage-артефакты.

## Дерево этапа

- `assignment/stages/stage_23_mobile_product_line`
  - Stage-артефакты текущего прохода.
- `code/docs/MOBILE_PRODUCT_LINE.md`
  - Общий runtime-документ product-line уровня.
- `code/docs/MOBILE_DRIVER.md`
  - Driver-ветка как существующий leaf внутри общей mobile product line.
- `code/docs/CORE_PLATFORM.md`
  - Shared mobile access seam: client kinds, role bundles, device/session lifetime.
- `code/docs/COMMUNICATIONS_RULES.md`
  - Inbox, chats, push/digest delivery для mobile logist и mobile manager.
- `code/docs/TRACKING_TELEMATICS.md`
  - Telemetry ingest, dedupe и mobile replay invariants.
- `code/docs/EXECUTION_CONTROL.md`
  - Incident/risk feed и quick actions для mobile logist.
- `code/docs/DOCUMENTS_BASIC.md`
  - Driver evidence capture и mobile logist review surface без смены ownership.
- `code/docs/REPORTS_BASIC.md`
  - KPI snapshots и digest source для mobile manager.

## Текущее implementation direction

- В runtime добавлены три mobile runtime subtrees:
  - `mobile-driver`;
  - `mobile-logist`;
  - `mobile-manager`.
- `code/apps/api/src/core/mobile-access.ts` уже задает shared mobile-access seam:
  - client kinds `mobile_driver`, `mobile_logist`, `mobile_manager`;
  - role bundles `driver`, `logist`, `manager`;
  - разные session lifetime для web и mobile surfaces.
- `core` session model уже несет `clientType`, `deviceId`, `deviceLabel`, `mobileRoleBundle`.
- `core` умеет revoke предыдущую mobile session для того же `userId + clientType + deviceId`.
- `code/packages/shared/src/contracts.ts` уже объявляет permission families:
  - `mobile_driver.*`;
  - `mobile_logist.*`;
  - `mobile_manager.*`.
- `communications`, `tracking`, `execution-control`, `documents` и `reports` уже содержат published contracts, на которые Stage 23 должен опираться вместо создания параллельной mobile-only бизнес-логики.

## Ветки product line

### 1. Driver Hardening

Текущая driver-ветка остается owner-срезом для:

- assigned trips;
- mobile status events;
- location ingest;
- driver photo evidence;
- driver chat;
- push registration.

Hardening-направление Stage 23:

- offline queue;
- retry/idempotency;
- background sync;
- scoped mobile login с device context;
- binary media/object pipeline;
- real push provider integration.

### 2. Mobile Logist

Новая mobile-logist ветка должна работать поверх уже существующих sibling owners:

- `execution-control` для incident feed и risky trips;
- `tracking` для текущего трека и provider health;
- `communications` для inbox, order/driver chat, push и quiet-hours;
- `documents` для фото-доказательств и order files;
- `tms` / `planning` для quick actions только через published APIs.

### 3. Mobile Manager

Новая mobile-manager ветка должна быть read-mostly поверх:

- `reports` для KPI и period aggregates;
- `execution-control` для critical trips и late-risk view;
- `tracking` для fleet activity snapshot;
- `communications` для weekly summary и critical alerts.

Manager mobile не должен становиться отдельным owner-узлом для аналитики, отчетов или коммуникаций.

## Shared mobile invariants

- Каждая mobile persona получает свой product surface, а не просто "mobile web того же кабинета".
- Mobile RBAC отделен от web navigation: доступ определяется через `mobile_driver.*`, `mobile_logist.*`, `mobile_manager.*`.
- Session обязана быть привязана к `clientType`; mobile route не должен принимать web session как эквивалентную.
- `deviceId` и `deviceLabel` являются частью security context, а не только UI metadata.
- Повторный login для того же `userId + clientType + deviceId` должен отзывать старую mobile session.
- Mobile shell не владеет orders, telemetry, incidents, documents, reports или chats как source of truth.
- Offline/retry действия должны быть идемпотентны и проходить через published APIs с явными replay keys.
- Driver evidence идет через `core` files и `documents`, telemetry через `tracking`, chats/push/digests через `communications`, risk feed через `execution-control`.

## Критерий runtime-закрытия Stage 23

- driver mobile доведен до product-grade по offline/retry/media/push/device-session требованиям;
- `mobile-logist` дает рабочий incident/risk/chat контур вне desktop;
- `mobile-manager` дает KPI/summary/drill-down контур вне desktop;
- mobile роли и session scopes разделены по продукту, а не сведены к одному общему shell;
- ни одна mobile-ветка не размывает ownership соседних доменных узлов.

## Результат текущего прохода

- Создан и внедрен отдельный Stage 23 mobile product line runtime.
- `apps/api/src/core/*` расширен mobile client/session seam для `mobile_driver`, `mobile_logist`, `mobile_manager`.
- `apps/api/src/mobile-driver/*` получил idempotent replay, scoped login и binary/base64 document upload.
- Добавлены новые runtime subtrees `apps/api/src/mobile-logist/*` и `apps/api/src/mobile-manager/*`.
- `apps/mobile/public/*` перестроен в persona-aware shell с `driver`, `logist`, `manager`, offline queue и browser/mobile smoke flow.
- Тестовый контур расширен Stage 23 route/store coverage.
- Stage docs и roadmap синхронизированы с фактическим runtime-состоянием.
