# Этап 22. Администрирование, Entitlements и Dynamic Forms

## Цель

Добавить отдельный platform-control слой для tenant administration: feature modules, edition/early-access entitlements, dynamic field schemas, service users и SaaS billing, не смешивая его с operational TMS логикой.

## Дерево изменений

- `assignment/stages/stage_22_admin_entitlements_dynamic_forms`
  - Stage-артефакты текущего прохода.
- `code/apps/api/src/admin-platform`
  - Новый API-узел: `types.ts`, `store.ts`, `routes.ts`.
- `code/apps/api/src/core/auth.ts`
  - Shared permission guard hook для backend entitlement checks.
- `code/apps/api/src/core/policy.ts`
  - Добавлены `admin_platform.read/manage`.
- `code/apps/api/src/core/store.ts`
  - Service-user backing helpers, invitation revoke, early-access feature flag bootstrap.
- `code/apps/api/src/tms/store.ts`
  - Добавлен `TmsFormPolicy` seam для dynamic required fields.
- `code/apps/api/src/runtime/local-state.ts`
  - Runtime snapshot хранит admin-platform state.
- `code/apps/web/public/index.html`
  - Добавлен отдельный раздел `admin`.
- `code/apps/web/public/app.js`
  - Реализованы modules, dynamic forms, service users, billing и aggregated admin catalog.
- `code/apps/api/src/routes.ts`
  - API version обновлена до `stage_22_admin_entitlements_dynamic_forms`.
- `code/docs/ADMIN_PLATFORM.md`
  - Ownership и публичные контракты Stage 22.

## Границы узла

- `admin-platform`
  - Владеет modules, entitlement checks, field schemas, service users, platform billing и aggregated admin workspace.
- `core`
  - По-прежнему владеет users, invitations, roles, feature flags, audit и auth sessions.
- `tms`
  - По-прежнему владеет orders и points; принимает только policy seam для required-field validation.
- `routing/documents/integrations/master-data`
  - Не отдают ownership admin-platform, только публикуют свои list APIs для admin catalog.

## Закрытые контуры

- `feature modules`
  - enable/disable per organization;
  - minimum edition;
  - early access through feature flags;
  - shared backend guard.
- `dynamic field schemas`
  - visibility;
  - required flags;
  - per-entity config for `order`, `cargo`, `order_point`, `bid`.
- `service users`
  - create;
  - rotate credentials;
  - disable;
  - bind to integration system and scopes.
- `platform billing`
  - billing account;
  - documents;
  - payments;
  - write-offs;
  - license period/status.

## Инварианты

- Модуль нельзя считать доступным только потому, что UI его показал: guard живет в backend.
- Dynamic required fields валидируются в `tms`, а не в web-only code.
- Service users являются реальными core users с audit trail и session revoke.
- Platform billing не смешивается с freight finance счетами и платежами по заказам.

## Критерий завершения

- организация реально включает/выключает модули;
- edition/early-access влияют на доступность API;
- обязательность полей не захардкожена в форме;
- service users управляются из admin contour;
- admin не смешан с operational TMS logic.
