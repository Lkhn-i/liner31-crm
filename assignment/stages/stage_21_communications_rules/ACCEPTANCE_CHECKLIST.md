# Acceptance Checklist

- [x] Добавлен stage-узел `stage_21_communications_rules`.
- [x] Создан новый API-модуль `code/apps/api/src/communications`.
- [x] В `packages/shared/src/contracts.ts` добавлены permissions для communication layer.
- [x] `core/policy.ts` выдает `communications.read/manage` нужным ролям.
- [x] `execution-control` публикует incidents/ETA/evaluation в automation sink.
- [x] `mobile-driver` chat умеет работать через communication threads и attachments.
- [x] Runtime snapshot хранит communication state.
- [x] Реализованы endpoints inbox/settings/rules/tasks/threads/messages/schedules/digest-runs.
- [x] Реализован topic channel matrix и quiet-hours.
- [x] Реализованы chats по `order`, `driver`, `vehicle`.
- [x] Реализованы assistant schedules для `weekly_summary` и `kpi_digest`.
- [x] Реализованы rule tasks для `route_deviation`, `missing_coordinates`, `long_stop`, `forecast_delay`, `overdue_point`.
- [x] `code/apps/web/public/index.html` содержит отдельный раздел `communications`.
- [x] `code/apps/web/public/app.js` содержит inbox, rules/tasks, settings, schedules и chat workspace flows.
- [x] `/api/v1/version` отражает `stage_21_communications_rules`.
- [x] Обновлены индексные и ownership-документы.

## Проверки

- [x] `node --check code/apps/api/src/communications/store.ts`
- [x] `node --check code/apps/api/src/communications/routes.ts`
- [x] `node --check code/apps/api/src/execution-control/store.ts`
- [x] `node --check code/apps/api/src/mobile-driver/store.ts`
- [x] `node --check code/apps/web/public/app.js`
- [x] `node --test apps/api/test/communications.test.ts`
- [x] `npm run lint`
- [x] `npm test`
- [x] локальный smoke: inbox/settings/rules/task -> chat -> digest schedule -> route deviation task delivery

## Ограничения

- [x] Каналы `email/mobile/push` остаются stub-delivery без внешнего провайдера.
- [x] Schedule execution пока запускается вручную из web/API, без отдельного cron orchestration.
- [x] Quiet-hours вычисляются локально без полноценных timezone calendars.
