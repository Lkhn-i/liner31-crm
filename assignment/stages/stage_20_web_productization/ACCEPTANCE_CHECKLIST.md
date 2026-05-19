# Acceptance Checklist

- [x] Добавлен stage-узел `stage_20_web_productization`.
- [x] `code/apps/web/public/index.html` заменен на операторский кабинет с рабочей навигацией.
- [x] `code/apps/web/public/styles.css` больше не описывает demo-shell и покрывает layout реального кабинета.
- [x] `code/apps/web/public/app.js` реализует login/signup/logout и session persistence.
- [x] `code/apps/web/public/app.js` реализует organization/users/roles/invitations/feature flags flows.
- [x] `code/apps/web/public/app.js` реализует registries для vehicles, trailers, drivers, counterparties, addresses.
- [x] `code/apps/web/public/app.js` реализует planning board, service windows, comments и recommendations.
- [x] `code/apps/web/public/app.js` реализует orders registry и selected order workspace.
- [x] Order workspace покрывает `summary`, `route`, `monitoring`, `documents`, `finance`, `activity`.
- [x] Route tab покрывает route templates и template-based calculation.
- [x] File upload/download flows проходят через публичные API endpoints.
- [x] Documents UI покрывает EDO connections, EDO send/status, certificates и ETRN title actions.
- [x] Reports UI поддерживает online build, queue job, status и export.
- [x] Integrations UI поддерживает systems, tasks, logs и mappings.
- [x] Raw API log оставлен только как вспомогательная диагностика.
- [x] `/api/v1/version` отражает `stage_20_web_productization`.
- [x] Обновлены `assignment/index.md`, `index.md`, `code/README.md`, `code/index.md`, `code/apps/index.md`, `code/docs/index.md`.
- [x] Добавлены `code/apps/web/index.md` и `code/docs/WEB_PRODUCTIZATION.md`.

## Проверки

- [x] `node --check code/apps/web/public/app.js`
- [x] `node --check code/apps/web/server.ts`
- [x] `npm run lint`
- [x] `npm test`
- [x] `npm run dev`
- [x] локальный HTTP smoke: `GET /health`, `GET /api/v1/version`, `GET /`
- [x] локальный product smoke: login/signup -> create directories -> create order -> route -> monitoring -> documents -> finance -> report
- [x] локальный advanced smoke: route template -> EDO connection/send/status -> certificate -> ETRN sign/send/status

## Ограничения

- [x] Web остается static app без framework/router migration.
- [x] Persona-specific UI и role-tailored кабинеты не входят в Stage 20.
- [x] Browser E2E automation suite пока не добавлена.
