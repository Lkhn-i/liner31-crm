# Этап 19. Runtime Hardening

## Цель

Начать перевод платформы из учебного in-memory runtime в более честный runtime-контур без слома доменных границ. В этом проходе Stage 19 закрывает шесть рабочих slice:

1. durable report jobs, internal worker contract и отдельный worker process;
2. file-backed persistence seam для `core` subtree;
3. file-backed persistence seam для `master-data` subtree.
4. file-backed persistence seam для `tms` subtree;
5. local runtime snapshot для оставшихся in-memory доменных store;
6. local file/object storage pipeline для upload payloads.

## Дерево изменений

- `code/apps/api/src/reports`
  - `jobs.ts` вводит `ReportJobRepository`, memory/file modes и default runtime wiring.
  - `store.ts` переводит report jobs на repository seam и execution modes `in_process` / `worker`.
  - `routes.ts` добавляет internal worker endpoints `claim` / `execute`.
- `code/apps/api/src/core`
  - `persistence.ts` вводит `CoreStorePersistence`, memory/file modes и snapshot format.
  - `store.ts` загружает `core` state из persistence seam и коммитит изменения обратно в snapshot store.
- `code/apps/api/src/master-data`
  - `persistence.ts` вводит `MasterDataStorePersistence`, memory/file modes и snapshot format.
  - `store.ts` загружает `master-data` state из persistence seam и коммитит изменения обратно в snapshot store.
- `code/apps/api/src/tms`
  - `persistence.ts` вводит `TmsStorePersistence`, memory/file modes и snapshot format.
  - `store.ts` загружает `tms` state из persistence seam и коммитит изменения обратно в snapshot store.
- `code/apps/api/src/runtime`
  - `local-state.ts` добавляет local checkpoint для `routing`, `tracking`, `execution-control`, `planning`, `start`, `fuel`, `mobile-driver`, `documents`, `finance` и `integrations`.
- `code/apps/api/src/core/object-storage.ts`
  - вводит `ObjectStorage`, memory/file modes и локальное хранение upload payloads под `CARGORUN_DATA_DIR/objects`.
- `code/apps/api/src/index.ts`
  - загружает runtime snapshot на старте и делает checkpoint после mutating HTTP requests.
- `code/apps/api/src/core/store.ts`
  - `getActorForUser` восстанавливает actor для server-side исполнения queued job от имени запрашивавшего пользователя.
  - `createFile` может сохранять `base64` payload через object storage, а `readFileContent` отдает сохраненное содержимое.
- `code/apps/api/src/config.ts`
  - `CARGORUN_INTERNAL_API_TOKEN` для internal API auth.
- `code/apps/worker`
  - отдельный long-running worker process с polling loop, graceful shutdown и JSON logs.
- `code/tools/dev.ts`
  - `npm run dev` поднимает согласованный local runtime: API + worker + file-backed report jobs, `core`, `master-data`, `tms`, runtime snapshot и object storage.
- `code/apps/api/test/reports.test.ts`
  - прямые тесты worker execution mode и internal routes.
- `code/apps/worker/test/report-jobs.test.ts`
  - тесты worker config/path parsing.
- `code/README.md`, `code/docs/*`, `code/apps/api/src/index.md`, `code/.env.example`
  - обновленная runtime-документация и env artifacts Stage 19 для report jobs, `core`, `master-data`, `tms`, runtime snapshot и object storage.

## Узел дерева

- `reports jobs runtime`
  - Владеет жизненным циклом `queued -> running -> completed|failed`.
  - Владеет persistence seam только для report jobs.
  - Не мигрирует весь `core`, `tms`, `finance` и другие домены на persistent repositories.
- `core persistence runtime`
  - Владеет snapshot persistence для organizations, users, roles, sessions, invitations, audit, notifications, feature flags и file metadata.
  - Не делает `master-data`, `tms`, `finance`, `documents` или `tracking` persistent в этом подэтапе.
- `master-data persistence runtime`
  - Владеет snapshot persistence для vehicles, trailers, drivers, groups, columns, couplings, counterparties, addresses, points, geofences и import jobs.
  - Не делает `tms`, `tracking`, `routing`, `planning`, `fuel` или `documents` persistent в этом подэтапе.
- `tms persistence runtime`
  - Владеет snapshot persistence для orders, order points, assignments, comments, history и numbering sequence.
  - Не делает `planning`, `execution-control`, `tracking`, `routing`, `finance` или `documents` persistent в этом подэтапе.
- `local runtime snapshot`
  - Владеет restart checkpoint для оставшихся local domain store, чтобы Stage 20 web-потоки не теряли состояние после перезапуска API.
  - Не меняет доменный ownership и не делает междоменные изменения транзакционными.
- `object storage runtime`
  - Владеет local сохранением upload payloads в `CARGORUN_DATA_DIR/objects`.
  - Не заменяет production S3-compatible storage.
- `worker`
  - Владеет polling loop, internal auth, retry-by-next-poll и process lifecycle.
  - Не владеет доменной логикой отчетов и не читает чужие store напрямую.

## Runtime API

- Public:
  - `POST /api/v1/reports/jobs`
  - `GET /api/v1/reports/jobs/:jobId`
  - `POST /api/v1/reports/jobs/:jobId/run`
- Internal:
  - `POST /internal/report-jobs/claim`
  - `POST /internal/report-jobs/:jobId/execute`

## Инварианты

- Tenant boundary и permission checks остаются в API reports boundary.
- Tenant boundary и permission checks в `core` не меняются при переключении `memory -> file`.
- Tenant boundary и assignability rules в `master-data` не меняются при переключении `memory -> file`.
- Tenant boundary, state machine и master-data assignment rules в `tms` не меняются при переключении `memory -> file`.
- Worker не получает прямого доступа к store; он идет только через internal HTTP contract.
- `worker` mode меняет только место исполнения, а не ownership данных.
- File-backed persistence для report jobs Stage 19 ограничена `report-jobs.json` и не выдается за полноценную PostgreSQL migration.
- File-backed persistence для `core` ограничена `core-store.json` и не выдается за полноценную domain-wide repository migration.
- File-backed persistence для `master-data` ограничена `master-data-store.json` и не выдается за полноценную domain-wide repository migration.
- File-backed persistence для `tms` ограничена `tms-store.json` и не выдается за полноценную domain-wide repository migration.
- Runtime snapshot ограничен `runtime-state.json`; это restart checkpoint, а не transactional unit-of-work между sibling domains.
- Object storage ограничен `CARGORUN_DATA_DIR/objects`; metadata-only file records остаются валидными, но не имеют readable payload.
- `npm run dev` должен поднимать согласованный runtime, где report jobs не исполняются через `queueMicrotask` внутри API, `core`, `master-data` и `tms` имеют свои snapshot files, оставшиеся доменные store checkpointed в `runtime-state.json`, а upload payloads пишутся в local object storage.

## Результат

Stage 19 реализован как честный переходный runtime slice:

- queued report jobs можно хранить вне памяти процесса;
- core state можно переживать restart API-процесса в local runtime;
- master-data state можно переживать restart API-процесса в local runtime;
- tms state можно переживать restart API-процесса в local runtime;
- routing/tracking/execution/planning/start/fuel/mobile/documents/finance/integrations state можно checkpointed переживать restart API-процесса в local runtime;
- uploaded file payloads можно хранить и читать из local object storage;
- API и worker разделены по runtime-процессам;
- local dev поднимает worker-aware конфигурацию;
- tests и docs фиксируют новый execution contract.

Полная миграция всех store на persistent repositories, Redis queue, transactional outbox и production S3-compatible storage остается Stage 20+ engineering work, но Stage 19 теперь достаточно закрыт для начала Stage 20 web-productization.
