# Acceptance Checklist

- [x] Добавлен stage-узел `stage_22_admin_entitlements_dynamic_forms`.
- [x] Создан новый API-модуль `code/apps/api/src/admin-platform`.
- [x] В `packages/shared/src/contracts.ts` добавлены `admin_platform.read/manage`.
- [x] `core/policy.ts` выдает `admin_platform.read/manage` нужным ролям.
- [x] `core/auth.ts` поддерживает shared permission guard hook.
- [x] `tms/store.ts` принимает `TmsFormPolicy` для dynamic required fields.
- [x] Runtime snapshot хранит admin-platform state.
- [x] Реализованы endpoints workspace/modules/field-schemas/service-users/billing.
- [x] Реализован shared entitlement guard для sibling APIs.
- [x] Реализованы service users create/rotate/disable.
- [x] Реализованы billing account, billing documents, payments и write-offs.
- [x] `code/apps/web/public/index.html` содержит отдельный раздел `admin`.
- [x] `code/apps/web/public/app.js` содержит admin workspace hydration, module forms, dynamic schema forms, service user flows и billing flows.
- [x] `/api/v1/version` отражает `stage_22_admin_entitlements_dynamic_forms`.
- [x] Обновлены индексные и ownership-документы.

## Проверки

- [x] `node --check code/apps/api/src/admin-platform/types.ts`
- [x] `node --check code/apps/api/src/admin-platform/store.ts`
- [x] `node --check code/apps/api/src/admin-platform/routes.ts`
- [x] `node --check code/apps/api/src/tms/store.ts`
- [x] `node --check code/apps/web/public/app.js`
- [x] `node --test apps/api/test/admin-platform.test.ts`
- [x] `npm run lint`
- [x] `npm test`
- [x] локальный smoke: admin workspace -> disable module -> dynamic field schema -> service user -> billing

## Ограничения

- [x] Edition/entitlement model пока локальный in-memory/file-runtime и не заменяет будущий PostgreSQL billing/account model.
- [x] Dynamic schemas пока управляют visibility/required только для текущих supported entities `order/cargo/order_point/bid`.
- [x] Web admin contour живет в общем operator shell, без отдельного persona-specific кабинета.
