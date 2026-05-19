# Environments

## local-dev

`local-dev` is the safe default runtime profile.

Purpose:

- developer workstation;
- local Docker Compose services;
- no real customer data.

URLs:

- API: `http://localhost:4100`
- Web: `http://localhost:4200`
- Mobile shell: `http://localhost:4300`
- Desktop API base: `http://127.0.0.1:4100`
- Desktop web URL: `http://127.0.0.1:4200`
- Mailpit: `http://localhost:8025`
- MinIO console: `http://localhost:9001`

Local runtime notes:

- `CARGORUN_CORE_STORE_MODE=file` persists the `core` snapshot in `CARGORUN_DATA_DIR/core-store.json`.
- `CARGORUN_MASTER_DATA_STORE_MODE=file` persists the `master-data` snapshot in `CARGORUN_DATA_DIR/master-data-store.json`.
- `CARGORUN_TMS_STORE_MODE=file` persists the `tms` snapshot in `CARGORUN_DATA_DIR/tms-store.json`.
- `CARGORUN_RUNTIME_SNAPSHOT_MODE=file` checkpoints the remaining local domain stores in `CARGORUN_DATA_DIR/runtime-state.json`.
- `postgres` can be used instead of `file` for the same snapshots; it stores them in `cargorun.runtime_snapshots` through `DATABASE_URL`.
- `CARGORUN_OBJECT_STORAGE_MODE=file` stores uploaded file payloads in `CARGORUN_DATA_DIR/objects`.
- `CARGORUN_DOCUMENT_STORAGE_MODE=local` stores document payloads in `CARGORUN_DOCUMENT_STORAGE_DIR`.
- `CARGORUN_REPORT_JOBS_STORE=file` persists queued/running/completed report jobs in `CARGORUN_DATA_DIR/report-jobs.json`.
- `CARGORUN_REPORT_JOBS_STORE=postgres` persists report jobs in `cargorun.runtime_snapshots`.
- `CARGORUN_REPORT_JOBS_MODE=worker` and `CARGORUN_INTERNAL_API_TOKEN` move report execution into the separate worker process.

Profile contract:

- `CARGORUN_RUNTIME_PROFILE=local-dev` or unset.
- `CARGORUN_BIND_HOST=127.0.0.1` by default.
- Non-loopback bind hosts are rejected unless `CARGORUN_RUNTIME_PROFILE=local-lan` or `production-cloud`.
- Default allowed origins are local web/mobile shell origins.
- `CARGORUN_PUBLIC_BASE_URL` defaults to `http://localhost:4100`.
- Web/mobile/desktop client helpers may use loopback API fallback only in this profile.

## local-lan

Purpose:

- local company server inside a trusted office/VPN LAN;
- shared data for several employee workstations;
- browser, mobile and future desktop clients connect to one server;
- no public internet exposure by default.

Target topology:

- API and worker run on the local server.
- PostgreSQL, Redis and object/file storage run on the local server or on dedicated LAN services.
- Document storage contract: [Document Storage](DOCUMENT_STORAGE.md).
- Desktop clients store only connection settings, secure session data, diagnostics and optional cache.
- The server remains the source of truth for orders, documents, finance, audit and integrations.
- Office server runtime details: [Office Server Runtime](OFFICE_SERVER_RUNTIME.md).

Required configuration contract:

- `CARGORUN_RUNTIME_PROFILE=local-lan`;
- explicit API bind host, for example `0.0.0.0` only in `local-lan`;
- explicit advertised base URL, for example `http://192.168.1.10:4100`;
- allowed origins for web/mobile/desktop shells;
- explicit `CARGORUN_API_BASE` or `CARGORUN_PUBLIC_BASE_URL` for web/mobile shells and desktop clients;
- explicit `CARGORUN_DESKTOP_WEB_URL` for installed desktop shells;
- host validation;
- firewall rules allowing only required LAN ports;
- backup directory outside ordinary user workstations;
- diagnostics that do not include secrets.

Rules:

- `local-lan` must not be enabled accidentally by `local`.
- business/runtime snapshots must use `postgres` modes for multi-employee LAN data.
- file-backed persistence is allowed for demo/dev only.
- PostgreSQL, Redis and MinIO Docker ports stay bound to `127.0.0.1` unless there is a deliberate admin network reason.
- LAN users reach API/web/mobile ports only.
- worker processes run only on the local server.
- desktop clients must use public API contracts and must not access database or object storage directly.
- desktop client environments must not include `DATABASE_URL`, `REDIS_URL`, object-storage secrets or document storage directories.
- desktop web wrapper stores its browser cookies/storage in the isolated Electron partition `persist:liner31-crm-desktop-shell`.
- switching a desktop client to another server clears that partition before loading the new web UI.
- desktop offline cache is stored per workstation in Electron `userData/offline-cache.json`.
- desktop offline cache is a read-only snapshot for viewing recent data when the server is unavailable.
- clearing the desktop session or switching server deletes the offline cache.
- offline cache must not contain bearer/refresh tokens, server secrets, primary database files or primary document storage.
- desktop update checks are disabled unless `CARGORUN_DESKTOP_UPDATE_URL` is explicitly configured.
- `CARGORUN_DESKTOP_AUTO_UPDATE=true` enables packaged-app startup checks against the configured feed.
- `CARGORUN_DESKTOP_LOG_LEVEL` controls file log verbosity for support diagnostics.

Minimal example:

```bash
CARGORUN_RUNTIME_PROFILE=local-lan
CARGORUN_BIND_HOST=0.0.0.0
CARGORUN_WEB_BIND_HOST=0.0.0.0
CARGORUN_MOBILE_BIND_HOST=0.0.0.0
CARGORUN_PUBLIC_BASE_URL=http://192.168.1.10:4100
CARGORUN_API_BASE=http://192.168.1.10:4100
CARGORUN_WEB_ORIGIN=http://192.168.1.10:4200
CARGORUN_MOBILE_ORIGIN=http://192.168.1.10:4300
CARGORUN_DESKTOP_ORIGIN=http://192.168.1.10:4400
CARGORUN_DESKTOP_API_BASE=http://192.168.1.10:4100
CARGORUN_DESKTOP_WEB_URL=http://192.168.1.10:4200
CARGORUN_ALLOWED_ORIGINS=http://192.168.1.10:4200,http://192.168.1.10:4300,http://192.168.1.10:4400
CARGORUN_ALLOWED_HOSTS=192.168.1.10,liner31.local
DATABASE_URL=postgres://cargorun:cargorun@127.0.0.1:5432/cargorun
REDIS_URL=redis://127.0.0.1:6379/0
OBJECT_STORAGE_ENDPOINT=http://127.0.0.1:9000
OBJECT_STORAGE_BUCKET=liner31-crm-local
CARGORUN_DOCUMENT_STORAGE_MODE=local
CARGORUN_DOCUMENT_STORAGE_DIR=.liner31-crm-data/documents
CARGORUN_DESKTOP_UPDATE_URL=http://192.168.1.10/releases/liner31-crm/
CARGORUN_DESKTOP_AUTO_UPDATE=false
CARGORUN_DESKTOP_LOG_LEVEL=info
```

Office server services:

```bash
npm run office:up
npm run migrate
npm run seed
npm run db:verify
npm run migrate:list
npm run office:backup
```

Local server installation kit:

```bash
cp infra/local-server/.env.example infra/local-server/.env
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
npm run server:backup
```

See [Local Server Installation](LOCAL_SERVER_INSTALLATION.md).

## dev

Purpose:

- shared development environment;
- unstable features;
- fake or anonymized data.

Rules:

- automatic deployment from development branch or manual trigger;
- logging can be verbose;
- external integrations use sandboxes/mocks.

## stage

Purpose:

- pre-production checks;
- acceptance testing;
- demo with realistic anonymized data.

Rules:

- production-like configuration;
- migrations tested before production;
- external providers use test contours where possible.

## prod

Purpose:

- real customer data.

Rules:

- no debug logs with personal data;
- secrets only from secret manager;
- backups enabled;
- monitoring and alerts enabled;
- support access requires audit reason.

## production-cloud

`production-cloud` is the cloud topology profile. It can be combined with `CARGORUN_ENV=prod`.

Rules:

- `CARGORUN_RUNTIME_PROFILE=production-cloud`.
- API bind host defaults to `0.0.0.0`.
- `CARGORUN_PUBLIC_BASE_URL` is required and must use HTTPS.
- every `CARGORUN_ALLOWED_ORIGINS` entry must use HTTPS.
- wildcard CORS is not supported.
- secure cookies must be enabled by deployment policy.

## Required environment variables

See `.env.example`.

Minimum for API:

- `CARGORUN_ENV`.
- `CARGORUN_RUNTIME_PROFILE`.
- `CARGORUN_PUBLIC_BASE_URL`.
- `CARGORUN_DESKTOP_WEB_URL`.
- `CARGORUN_ALLOWED_ORIGINS`.
- `CARGORUN_ALLOWED_HOSTS`.
- `CARGORUN_API_PORT`.
- `CARGORUN_CORE_STORE_MODE`.
- `CARGORUN_MASTER_DATA_STORE_MODE`.
- `CARGORUN_TMS_STORE_MODE`.
- `CARGORUN_RUNTIME_SNAPSHOT_MODE`.
- `CARGORUN_OBJECT_STORAGE_MODE`.
- `CARGORUN_DOCUMENT_STORAGE_MODE`.
- `CARGORUN_DOCUMENT_STORAGE_DIR`.
- `CARGORUN_DATA_DIR`.
- `DATABASE_URL`.
- `REDIS_URL`.
- `OBJECT_STORAGE_ENDPOINT`.
- `OBJECT_STORAGE_BUCKET`.

## Deployment notes

Stage 1 provides local Docker Compose only. Production deployment must be designed after the framework and hosting choice are finalized.
