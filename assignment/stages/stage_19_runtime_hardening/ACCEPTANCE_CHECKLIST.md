# Acceptance Checklist

- [x] Добавлен stage-узел `stage_19_runtime_hardening`.
- [x] Добавлен runtime seam `code/apps/api/src/reports/jobs.ts`.
- [x] Добавлен runtime seam `code/apps/api/src/core/persistence.ts`.
- [x] Добавлен runtime seam `code/apps/api/src/master-data/persistence.ts`.
- [x] Добавлен runtime seam `code/apps/api/src/tms/persistence.ts`.
- [x] Добавлен runtime checkpoint `code/apps/api/src/runtime/local-state.ts`.
- [x] Добавлен object storage seam `code/apps/api/src/core/object-storage.ts`.
- [x] `ReportsStore` поддерживает execution mode `in_process` и `worker`.
- [x] Report jobs могут храниться в `memory` и `file` repository modes.
- [x] `CoreStore` поддерживает `memory` и `file` persistence modes без изменения публичного API routes.
- [x] `MasterDataStore` поддерживает `memory` и `file` persistence modes без изменения публичного API routes.
- [x] `TmsStore` поддерживает `memory` и `file` persistence modes без изменения публичного API routes.
- [x] Добавлены internal endpoints `POST /internal/report-jobs/claim` и `POST /internal/report-jobs/:jobId/execute`.
- [x] Internal auth поддерживает `CARGORUN_INTERNAL_API_TOKEN`.
- [x] Добавлен отдельный runtime-узел `code/apps/worker`.
- [x] `npm run dev` поднимает согласованный local runtime с worker и file-backed report jobs.
- [x] `npm run dev` поднимает API с file-backed `core` state.
- [x] `npm run dev` поднимает API с file-backed `master-data` state.
- [x] `npm run dev` поднимает API с file-backed `tms` state.
- [x] `npm run dev` поднимает API с `CARGORUN_RUNTIME_SNAPSHOT_MODE=file`.
- [x] `npm run dev` поднимает API с `CARGORUN_OBJECT_STORAGE_MODE=file`.
- [x] `/api/v1/version` отражает `stage_19_runtime_hardening`.
- [x] Обновлены `code/README.md`, `code/docs/REPORTS_BASIC.md`, `code/docs/ARCHITECTURE.md`, `code/docs/OBSERVABILITY.md`.
- [x] Обновлены `code/docs/CORE_PLATFORM.md` и `code/docs/ENVIRONMENTS.md`.
- [x] Обновлены `code/docs/MASTER_DATA.md` и `code/docs/TMS_ORDERS.md`.
- [x] Обновлены `code/apps/api/src/index.md` и `code/.env.example`.
- [x] Добавлены API-тесты Stage 19 для worker mode и internal routes.
- [x] Добавлены core persistence tests на restart/load.
- [x] Добавлены object storage tests на restart/load.
- [x] Добавлены master-data persistence tests на restart/load.
- [x] Добавлены tms persistence tests на restart/load.
- [x] Добавлены local runtime snapshot tests на restart/load.
- [x] Добавлены worker unit tests.

## Проверки

- [x] `npm run lint`
- [x] `npm test`
- [x] `npm run migrate:list`
- [x] локальный HTTP smoke: login -> create report job -> poll completed
- [x] локальный process smoke: `npm run dev` поднимает API, worker, web и mobile
- [x] локальный restart smoke: создать core state, перезапустить API, подтвердить сохранение
- [x] локальный restart smoke: создать master-data state, перезапустить API, подтвердить сохранение
- [x] локальный restart smoke: создать TMS order, перезапустить API, подтвердить сохранение order/history/comments/assignments
- [x] локальный restart smoke: создать dependent domain state, перезапустить API, подтвердить сохранение через `runtime-state.json`
- [x] локальный restart smoke: загрузить file payload, перезапустить API, подтвердить чтение payload

## Ограничения текущего runtime

- [x] Explicit persistent seam реализован только для `core`, `master-data`, `tms` и report jobs; остальные домены закрыты local checkpoint snapshot.
- [x] Runtime snapshot не является транзакцией между sibling stores.
- [x] Worker пока использует internal HTTP polling, а не Redis/BullMQ/Temporal.
- [x] Object storage реализован как local file-backed storage, а не production S3 adapter.
- [x] Stage 20+ должен заменить local snapshots на normal repositories/outbox/queue там, где это нужно для production-grade поведения.
