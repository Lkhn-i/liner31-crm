# Admin Platform

Документ фиксирует ownership Stage 22 platform-control слоя поверх существующего Liner31 CRM runtime.

## Узел

- `apps/api/src/admin-platform`
  - Владеет organization feature modules, edition/early-access entitlements, dynamic field schemas, service users, platform billing и aggregated admin catalog.
- `apps/api/src/core`
  - Остается владельцем пользователей, ролей, feature flags, invitations, audit и auth-сессий.
- `apps/api/src/tms`
  - Остается владельцем orders/points/assignments, но принимает `TmsFormPolicy` для required-field checks.
- `apps/web`
  - Показывает admin workspace для modules, field schemas, service users, billing и template/integration catalogs.

## Инварианты

- `admin-platform` не становится новым источником истины для orders, routing, documents или freight finance.
- Entitlement guard работает как shared backend hook, а не только как UI-скрытие секций.
- Dynamic forms управляют только visibility/required policy; сами domain entities остаются owned своими sibling stores.
- Service users создаются как core-backed `integration_user`, поэтому rotate/disable должны отзывать активные сессии.
- Platform billing отделен от операционных счетов/платежей по заявкам.

## Публичные контракты

- `GET /api/v1/admin-platform/workspace`
- `GET /api/v1/admin-platform/modules`
- `PATCH /api/v1/admin-platform/modules/:key`
- `GET /api/v1/admin-platform/field-schemas`
- `PATCH /api/v1/admin-platform/field-schemas/:entityType/:fieldKey`
- `GET|POST /api/v1/admin-platform/service-users`
- `POST /api/v1/admin-platform/service-users/:id/rotate`
- `POST /api/v1/admin-platform/service-users/:id/disable`
- `GET /api/v1/admin-platform/billing`
- `PATCH /api/v1/admin-platform/billing/account`
- `POST /api/v1/admin-platform/billing/documents`
- `POST /api/v1/admin-platform/billing/payments`
- `POST /api/v1/admin-platform/billing/write-offs`

## Supported modules

- `start`
- `orders`
- `routing`
- `tracking`
- `execution`
- `planning`
- `communications`
- `mobile_driver`
- `documents`
- `finance`
- `reports`
- `integrations`
- `fuel`

## Dynamic field entities

- `order`
- `cargo`
- `order_point`
- `bid`

## Error model

- `MODULE_DISABLED`
- `MODULE_EDITION_BLOCKED`
- `LICENSE_INACTIVE`
- `FIELD_SCHEMA_NOT_FOUND`
- `FIELD_VISIBILITY_LOCKED`
- `FIELD_REQUIRED_LOCKED`
- `FIELD_SCHEMA_INVALID`
- `SERVICE_USER_NAME_REQUIRED`
- `DYNAMIC_FIELD_REQUIRED`

## Runtime and tests

- Runtime snapshot stores admin-platform maps through `apps/api/src/runtime/local-state.ts`.
- Web admin surface lives in `apps/web/public/index.html` and `apps/web/public/app.js`.
- Stage 22 test coverage lives in `apps/api/test/admin-platform.test.ts`.
