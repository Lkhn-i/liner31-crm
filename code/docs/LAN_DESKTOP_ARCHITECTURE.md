# LAN Server and Desktop Clients

## Purpose

Этот документ фиксирует Stage 1 новой целевой модели: Liner31 CRM platform должна уметь работать как локальная клиент-серверная система в сети компании.

Ключевое решение: desktop-приложение сотрудника не становится владельцем данных. Главный источник истины остается на локальном сервере компании.

## Target Topology

```text
Company LAN
├── Local server
│   ├── API
│   ├── worker
│   ├── PostgreSQL
│   ├── Redis
│   ├── object/file storage
│   ├── backups
│   └── diagnostics
├── Employee desktops
│   └── installed desktop client
├── Browser clients
│   └── web cabinet
└── Driver devices
    └── mobile shell
```

## Product Decision

The product should not become a fully local per-user app. That model breaks shared logistics workflows because every workstation can diverge.

Target model:

- server stores organizations, users, orders, vehicles, documents, finance, audit and integrations;
- clients connect through the same public API;
- desktop may cache data and documents locally, but cannot be the source of truth;
- worker jobs run on the server, never on employee desktops;
- web and mobile remain supported entrypoints.

## Runtime Ownership

### `apps/api`

Owns:

- authentication and session rules;
- permissions and roles;
- organization scoping;
- domain state mutations;
- audit log;
- file/document metadata;
- integration boundaries;
- health/readiness/metrics.

Rules:

- no desktop/web/mobile direct access to stores;
- LAN mode must use the same HTTP API contracts as web mode;
- every client-visible environment or auth contract must be documented.

### `apps/worker`

Owns:

- report jobs;
- heavy server-side background work;
- integration jobs that should not block user requests.

Rules:

- worker runs beside API on the local server;
- worker uses internal server credentials;
- worker is not packaged into employee desktop clients.

### `apps/web`

Owns:

- browser operator cabinet;
- browser navigation;
- same-origin shell behavior.

Rules:

- web stays available for LAN users who do not install desktop;
- desktop can reuse web UI, but web remains independently runnable.

### `apps/mobile`

Owns:

- driver-focused mobile UI;
- mobile-specific offline queue and driver flows.

Rules:

- mobile uses server-side permissions;
- LAN changes cannot introduce desktop-only domain behavior.

### `apps/desktop`

Owns now:

- Electron installed client shell;
- server URL setup;
- server availability diagnostics;
- current web UI loading inside the app window;
- secure local session storage boundary;
- direct server data-source guard;
- public API contract discovery.

Will own later:

- connection diagnostics;
- optional local cache;
- future installer/update flow.

Will not own:

- database schema;
- document source of truth;
- permissions;
- domain lifecycle rules;
- background jobs.

## Environment Model

Required named environments:

- `local`: developer workstation, loopback by default.
- `local-lan`: company local server, reachable inside LAN only.
- `dev`: shared development.
- `stage`: acceptance.
- `prod`: internet/cloud production if needed later.

`local-lan` must be explicit. Opening API on `0.0.0.0` is not allowed as an accidental side effect of `local`.

## Data and File Storage

For `local-lan`, server storage must be durable:

- PostgreSQL for business data;
- Redis for queues/cache/session support where needed;
- object/file storage for documents;
- scheduled backups;
- tested restore path.

The current file-backed Stage 19 runtime is acceptable for development/demo. It is not the target storage for multiple employees in LAN.

Document storage rule: desktop clients may cache opened document bytes, but primary document payloads and metadata stay on the local server. Details: [Document Storage](DOCUMENT_STORAGE.md).

## Security Baseline

Before exposing the server in LAN, the implementation must cover:

- explicit API bind host and public base URL;
- allowed origins for web/mobile/desktop shells;
- host validation;
- session revocation;
- audit events for desktop login/logout;
- no secrets in client bundles or logs;
- firewall notes for the local server;
- backup files protected from ordinary desktop users.

## Stage 1 Scope

In scope now:

- document target topology;
- update project tree ownership;
- add `local-lan` environment contract;
- keep desktop as a planned sibling node;
- keep current runtime behavior unchanged.

Out of scope now:

- creating `apps/desktop` runtime;
- changing API bind behavior;
- introducing installer builds;
- implementing local cache;
- replacing file-backed dev stores with PostgreSQL runtime.

## Migration Path

1. Document architecture and ownership.
2. Add explicit `local-lan` environment support.
3. Make server storage durable for LAN.
4. Stabilize API/client contracts.
5. Create `apps/desktop` as a sibling client.
6. Reuse web UI through desktop shell.
7. Add local cache and diagnostics.
8. Package installer and update flow.
9. Validate multi-client LAN scenario.

10. Package desktop installer and update flow.
11. Package local server installation kit.

## Acceptance Criteria for Stage 1

- `TREE.md` names the LAN/Desktop target model.
- `code/index.md` shows `worker` and planned `desktop` ownership.
- `code/docs/index.md` links this document.
- `code/docs/ENVIRONMENTS.md` includes `local-lan`.
- Runtime commands still pass because this stage must not alter behavior.

## Stage 2 Status

Implemented runtime profile contract:

- `local-dev` remains the safe default and binds loopback.
- `local-lan` can bind `0.0.0.0`, but requires `CARGORUN_PUBLIC_BASE_URL` and explicit allowed origins.
- `production-cloud` requires HTTPS public base URL and HTTPS origins.
- Web and mobile shells can use `CARGORUN_PUBLIC_BASE_URL` through `CARGORUN_API_BASE`.
- API CORS no longer falls back to a trusted origin for unknown origins.
- API validates request host against configured hosts.

## Stage 3 Status

Implemented office server storage contour:

- `docker-compose.yml` now runs restartable PostgreSQL, Redis and MinIO services with named durable volumes.
- infrastructure ports remain loopback-bound by default; API/web/mobile are the only services intended for LAN clients.
- empty PostgreSQL volumes apply `db/migrations` and `db/seeds` on first initialization.
- MinIO bucket initialization is explicit through `minio-init`.
- Redis has persistent append-only/RDB storage enabled.
- `npm run db:verify` checks migration/seed assets before office rollout.
- `npm run office:backup` creates PostgreSQL, Redis and MinIO backup artifacts.
- `npm run office:restore` restores those artifacts with an explicit confirmation guard.
- `local-lan` server-kit defaults core, master-data, TMS, remaining runtime state and report jobs to PostgreSQL-backed snapshot persistence.
- `cargorun.runtime_snapshots` is the current durable server-side bridge until every domain gets normalized repositories.

Current implementation boundary: Stage 3 now removes file-backed business/runtime state from the LAN server defaults. The next storage step is replacing JSONB runtime snapshots with normalized PostgreSQL repositories per domain.

## Stage 11 Status

Implemented local server installation kit:

- `infra/local-server/docker-compose.yml` runs API, worker, web, mobile, PostgreSQL, Redis, MinIO and Mailpit as one server contour.
- `infra/local-server/.env.example` defines the administrator-facing LAN address, allowed origins, allowed hosts and service secrets.
- `npm run server:config` validates the kit Compose file with the example environment.
- `npm run server:up` starts the local server kit from `infra/local-server/.env`.
- `npm run server:migrate` and `npm run server:seed` explicitly apply SQL assets to the kit PostgreSQL service.
- `npm run server:backup` includes PostgreSQL, Redis, MinIO and `app_data`; business/runtime snapshots are in PostgreSQL, while `app_data` covers local document payload storage.
- The kit is documented in [Local Server Installation](LOCAL_SERVER_INSTALLATION.md).

## Stage 4 Status

Implemented document storage boundary:

- payload storage is now represented by explicit `file-storage` adapters;
- `local-storage` is the office-server filesystem adapter;
- `s3-storage` has a reserved adapter boundary for future S3-compatible implementation;
- document-owned files are rejected by the generic `/api/v1/files` upload route;
- order attachments accept payloads through `/api/v1/documents/orders/:orderId/attachments`;
- file content reads continue to enforce organization scope and server-side permissions;
- desktop ownership is documented as local cache only.

## Stage 6 Status

Implemented stable API/client contract boundary:

- `packages/shared/src/api-contract.ts` publishes the public `/api/v1` contract for web, desktop, mobile, worker and external clients.
- `GET /api/v1/client/contract` returns machine-readable client rules, route groups and invariants.
- `GET /api/v1/version` now includes `publicApiContractVersion`.
- `apps/desktop` exists as an API-only adapter with config guard against `DATABASE_URL`, `REDIS_URL`, object-storage secrets and document storage folders.
- desktop login goes through `/api/v1/auth/login` with `clientType = desktop` and device metadata.
- web and mobile shells resolve API base through one shared helper: `local-dev` may fallback to loopback, but `local-lan` and `production-cloud` must set an explicit API/public base URL.
- role and permission rules remain server-owned; desktop can use permissions only as UX hints.

Details: [Public API Contract](API_CONTRACT.md).

## Stage 5 Status

Implemented auth/session hardening for LAN clients:

- sessions expose exact `clientType` and grouped `clientFamily`;
- public session API hides token hashes and returns active/expired/revoked state;
- `POST /api/v1/me/devices/logout` logs out a selected device by `deviceId` and `clientType` or `clientFamily`;
- login/logout/revoke audit includes device metadata;
- web/mobile shell cookies expire with the server refresh lifetime;
- roles remain API-owned, desktop uses permissions only as UI hints.

Details: [Auth And Sessions](AUTH_SESSIONS.md).

## Stage 7 Status

Implemented first desktop shell:

- `apps/desktop/main/main.mjs` starts the Electron application window.
- `apps/desktop/renderer/connect.html` shows the server connection screen.
- desktop saves the normalized web shell server URL in Electron `userData`.
- server availability checks cover `/health`, `/api/v1/client/contract` and `/`.
- successful connection opens the existing web interface inside the desktop application.
- business logic, permissions and documents remain server-owned; desktop does not import API stores or local data sources.

## Stage 8 Status

Implemented desktop wrapper over current web UI:

- desktop continues to reuse `apps/web` as the primary interface inside the Electron window;
- Electron web contents use a dedicated persistent session partition named `persist:liner31-crm-desktop-shell`;
- switching server or clearing the desktop session removes cookies, localStorage, IndexedDB, CacheStorage, service workers and cache from that partition;
- the connection screen owns shell IPC, while the remote web UI does not receive `window.liner31CrmDesktop`;
- window navigation is limited to the selected web shell origin;
- external HTTP/HTTPS/mailto links are delegated to the operating system browser;
- no desktop-specific business UI was introduced.

## Stage 9 Status

Implemented minimal local cache and read-only offline mode:

- desktop main process owns `offline-cache.json` inside Electron `userData`;
- cache refresh uses the selected web shell URL and the current HttpOnly web session cookie from `persist:liner31-crm-desktop-shell`;
- cache reads only allowlisted public API routes through the web shell: user context, reference lists, latest orders, order documents and order document-file metadata;
- cached reference lists: vehicles, trailers, drivers, counterparties and addresses;
- cached latest orders default to `20` rows;
- document cache is metadata-only at this stage; primary document bytes stay on the local server storage;
- the offline screen is read-only and shows a clear server-unavailable message;
- offline editing, mutation queues and conflict resolution are explicitly not implemented;
- clearing the desktop session or switching server also removes the offline cache.

## Stage 10 Status

Implemented desktop install/update/supportability contour:

- desktop has Electron Builder metadata for `Liner31 CRM`, stable `appId` and Windows x64 NSIS installer target;
- app icon assets are generated into `apps/desktop/build/icon.ico`, `icon.icns` and `icon.png`;
- root scripts expose repeatable packaging commands: `desktop:icons`, `desktop:pack`, `desktop:dist`, `desktop:dist:win`, `desktop:dist:mac`, `desktop:dist:all`;
- Electron main process configures app logs and app user model id;
- connection screen and app menu expose local diagnostics, logs folder opening, support log export and manual update check;
- diagnostics combine server availability, offline cache status, update status, desktop version/platform and logs path;
- support log export is explicit user action and redacts common token/cookie/password shapes;
- update checks are disabled by default and become active only when `CARGORUN_DESKTOP_UPDATE_URL` is configured;
- automatic update checks can be enabled with `CARGORUN_DESKTOP_AUTO_UPDATE=true`, but manual installer update remains the fallback route.
