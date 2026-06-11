# Liner31 CRM

Единый runnable-монорепозиторий для учебной платформы класса Liner31 CRM.

## Stack

- Runtime: Node.js 25+ with native TypeScript type stripping.
- Monorepo: npm workspaces.
- API: Node HTTP service with explicit module boundaries.
- Web: productized operator cabinet served by a small Node server.
- Mobile: PWA-like driver shell.
- Desktop: Electron installed employee client for LAN server mode.
- Database target: PostgreSQL.
- Queue target: Redis.
- Document/object storage target: local adapter now, S3-compatible adapter boundary later.
- Local infrastructure: Docker Compose.

## Quick Start

```bash
npm run lint
npm test
npm run migrate:list
npm run dev:api
```

If system `node` / `npm` is broken but a bundled Codex Node is available, run root check scripts without `npm`:

```bash
CODEX_NODE=/path/to/codex-primary-runtime/dependencies/node/bin/node
"$CODEX_NODE" tools/codex-check.mjs lint
"$CODEX_NODE" tools/codex-check.mjs test
"$CODEX_NODE" tools/codex-check.mjs db:verify
```

`tools/codex-check.mjs` is intentionally limited to root verification scripts and refuses nested `npm run ...` recursion.

API defaults:

- API: `http://localhost:4100`
- Worker: background process that polls `http://localhost:4100`
- Web cabinet: `http://localhost:4200`
- Mobile shell: `http://localhost:4300`
- Desktop shell: `npm run dev:desktop`, default server URL `http://127.0.0.1:4200`

LAN/Desktop target:

- Local company server owns API, worker, database, object/file storage and backups.
- Employee desktop clients connect to that server through the public API.
- Desktop opens the current web shell inside an Electron window and stores the server URL plus optional read-only offline cache locally.
- Desktop web sessions are isolated in an Electron partition and cleared when switching server.
- Desktop offline cache covers reference lists, latest orders and document metadata for viewing when the server is unavailable.
- Desktop offline cache does not support editing, mutation queues or conflict resolution.
- Desktop must not store the primary database or primary document repository locally.
- Architecture contract: [LAN Server and Desktop Clients](docs/LAN_DESKTOP_ARCHITECTURE.md).
- Office server runtime contract: [Office Server Runtime](docs/OFFICE_SERVER_RUNTIME.md).
- Document storage contract: [Document Storage](docs/DOCUMENT_STORAGE.md).

LAN server profile example:

```bash
CARGORUN_RUNTIME_PROFILE=local-lan \
CARGORUN_BIND_HOST=0.0.0.0 \
CARGORUN_PUBLIC_BASE_URL=http://192.168.1.10:4100 \
CARGORUN_API_BASE=http://192.168.1.10:4100 \
CARGORUN_DESKTOP_WEB_URL=http://192.168.1.10:4200 \
CARGORUN_ALLOWED_ORIGINS=http://192.168.1.10:4200,http://192.168.1.10:4300 \
CARGORUN_ALLOWED_HOSTS=192.168.1.10 \
npm run dev
```

Default local development remains loopback-only. A non-loopback bind host requires `CARGORUN_RUNTIME_PROFILE=local-lan` or `production-cloud`.

Install the local LAN server kit:

```bash
cp infra/local-server/.env.example infra/local-server/.env
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
```

The kit runs API, worker, web, mobile, PostgreSQL, Redis, MinIO and Mailpit through [Local Server Installation](docs/LOCAL_SERVER_INSTALLATION.md). For the study project this is the server installer path; a polished installer can be added later.

Run all local app shells:

```bash
npm run dev
```

Run the worker alone:

```bash
npm run dev:worker
```

Run the desktop shell after API and web are started:

```bash
npm run dev:desktop
```

Build desktop installer artifacts:

```bash
npm run desktop:icons
npm run desktop:pack
npm run desktop:dist:win
npm run desktop:dist:mac
```

`desktop:dist:win` is the Windows x64 NSIS installer command. `desktop:dist:mac` creates macOS DMG and ZIP artifacts from the same Electron desktop shell. Validate final installers on their target OS before giving them to employees.

Worker env defaults:

- `CARGORUN_API_BASE=http://localhost:4100`
- `CARGORUN_INTERNAL_API_TOKEN=local-internal-token` for `npm run dev`
- `CARGORUN_CORE_STORE_MODE=file` for `npm run dev`
- `CARGORUN_MASTER_DATA_STORE_MODE=file` for `npm run dev`
- `CARGORUN_TMS_STORE_MODE=file` for `npm run dev`
- `CARGORUN_RUNTIME_SNAPSHOT_MODE=file` for `npm run dev`
- `CARGORUN_OBJECT_STORAGE_MODE=file` for `npm run dev`
- `CARGORUN_DOCUMENT_STORAGE_MODE=local` for office server document payloads
- `CARGORUN_WORKER_REPORTS_POLL_PATH=/internal/report-jobs/claim`
- `CARGORUN_WORKER_REPORTS_RUN_PATH_TEMPLATE=/internal/report-jobs/{jobId}/execute`
- `CARGORUN_WORKER_POLL_INTERVAL_MS=3000`
- `CARGORUN_WORKER_REQUEST_TIMEOUT_MS=10000`
- `CARGORUN_REPORT_JOBS_MODE=worker` for `npm run dev`
- `CARGORUN_REPORT_JOBS_STORE=file` for `npm run dev`
- `CARGORUN_DATA_DIR=.liner31-crm-data`

Current Stage 19 local persistence defaults:

- `core-store.json` keeps organizations, users, sessions, roles, invitations, notifications, file metadata, feature flags and audit log.
- `master-data-store.json` keeps vehicles, trailers, drivers, groups, columns, couplings, counterparties, addresses, points, geofences and import jobs.
- `tms-store.json` keeps orders, order points, assignments, comments, history and order numbering state.
- `runtime-state.json` keeps local snapshots for remaining in-memory domain state: routing, tracking, execution-control, planning, start, fuel, mobile-driver, documents, finance and integrations.
- `documents/` keeps local document payloads when `CARGORUN_DOCUMENT_STORAGE_MODE=local`.
- `report-jobs.json` keeps queued/running/completed report jobs for the worker slice.

Stage 19 worker wiring uses these internal API endpoints:

- `POST /internal/report-jobs/claim` returns `204` when there is no queued job, or JSON containing the claimed job.
- `POST /internal/report-jobs/:jobId/execute` asks the API to execute a claimed report job.

The API side now supports both `x-liner31-internal-token` and `Authorization: Bearer ...` for internal auth. `npm run dev` starts a coherent local runtime where report jobs are file-backed and executed by the separate worker process, `core`, `master-data` and `tms` use their own file-backed stores, remaining local domain state is checkpointed into `runtime-state.json`, and document payloads can survive API restarts through the local file-storage adapter.

Run infrastructure:

```bash
npm run office:up
npm run migrate
npm run seed
npm run db:verify
npm run migrate:list
```

Backup and restore:

```bash
npm run office:backup
CARGORUN_RESTORE_CONFIRM=restore npm run office:restore -- /absolute/path/to/backup
```

## Repository Layout

```text
code
├── apps
│   ├── api
│   ├── worker
│   ├── web
│   ├── mobile
│   └── desktop
├── packages
│   └── shared
├── db
│   ├── migrations
│   └── seeds
├── infra
│   └── k8s
├── tools
└── docs
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [LAN Server and Desktop Clients](docs/LAN_DESKTOP_ARCHITECTURE.md)
- [Local Server Installation](docs/LOCAL_SERVER_INSTALLATION.md)
- [Core Platform](docs/CORE_PLATFORM.md)
- [Master Data](docs/MASTER_DATA.md)
- [TMS Orders](docs/TMS_ORDERS.md)
- [Tracking](docs/TRACKING_TELEMATICS.md)
- [Planning](docs/PLANNING_ADVANCED.md)
- [Documents](docs/DOCUMENTS_BASIC.md)
- [Finance](docs/FINANCE_BASIC.md)
- [Reports](docs/REPORTS_BASIC.md)
- [Integrations](docs/INTEGRATIONS_ERP_MVP.md)
- [Fuel](docs/FUEL_MANAGEMENT.md)
- [Communications and Rules](docs/COMMUNICATIONS_RULES.md)
- [Web Productization](docs/WEB_PRODUCTIZATION.md)
- [Desktop Distribution](docs/DESKTOP_DISTRIBUTION.md)
- [Desktop App](apps/desktop/index.md)

## Tree-Oriented Rules

- Runtime changes stay inside `code/`.
- Each API module owns its own `types.ts`, `store.ts`, `routes.ts`, tests and docs.
- Shared behavior moves to `packages/shared` only when at least two runtime siblings need the same contract.
- Desktop is a sibling client over the public API, not a source of truth for domain state.
- Stage materials in `../assignment/stages/` are historical implementation notes, not runtime ownership boundaries.
