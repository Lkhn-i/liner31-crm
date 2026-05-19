# Local Server Installation

## Purpose

`infra/local-server` is the first installation kit for a company LAN server. It is intentionally Docker Compose based: simple enough for the study project, but already close to how an administrator would install the shared server.

## Tree Ownership

```text
code
├── infra/local-server     # installation kit and compose topology
├── db                     # migrations and seed SQL consumed by the kit
├── tools                  # thin admin commands for migrate, seed, backup, restore
├── apps/api               # business API, source-of-truth boundary
├── apps/worker            # server-side jobs
├── apps/web               # LAN web shell
└── apps/mobile            # LAN mobile shell
```

`infra/local-server` does not own business logic. It packages and runs the existing server-side nodes.

## Install Flow

Run from `code/`:

```bash
cp infra/local-server/.env.example infra/local-server/.env
```

Edit `infra/local-server/.env` and set:

- real LAN server address in every `192.168.1.10` URL;
- strong `POSTGRES_PASSWORD`;
- strong `MINIO_ROOT_PASSWORD`;
- strong `CARGORUN_INTERNAL_API_TOKEN`;
- explicit `CARGORUN_ALLOWED_ORIGINS` and `CARGORUN_ALLOWED_HOSTS`.

Then run:

```bash
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
```

`server:config` validates the committed template. `server:config:local` validates the administrator's edited `.env`.

The short conceptual flow is:

```bash
docker compose up -d
npm run migrate
npm run seed
```

In this repository the concrete server-kit commands use `infra/local-server/docker-compose.yml` and `infra/local-server/.env` so the installation contour stays separate from developer `office:*` infrastructure.

## Services

- `api` exposes `4100` to the LAN.
- `web` exposes `4200` to the LAN.
- `mobile` exposes `4300` to the LAN.
- `worker` runs internal server jobs.
- `postgres`, `redis`, `minio` and `mailpit` stay loopback-bound by default.

The desktop client should be pointed to:

```text
http://<server-lan-address>:4200
```

## Data and Backups

Docker volumes:

- `app_data` keeps local document storage and any explicitly enabled legacy file payloads.
- `postgres_data` keeps PostgreSQL data, including `cargorun.runtime_snapshots` for core, master-data, TMS, remaining runtime state and report jobs.
- `redis_data` keeps Redis data.
- `minio_data` keeps MinIO data.

Back up the server:

```bash
npm run server:backup
```

Restore requires explicit confirmation:

```bash
CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- /absolute/path/to/backup
```

`server:backup` includes `app-data.tar` in addition to PostgreSQL, Redis and MinIO artifacts because the default server-kit uses local document payload storage. Business/runtime snapshots are backed up through `postgres.dump`.

## Operations

```bash
npm run server:logs
npm run server:down
```

Health checks from the server machine:

```bash
npm run health:local
```

For a LAN machine, check:

- `http://<server>:4200/health`;
- `http://<server>:4300/health`;
- `http://<server>:4100/health`.

## Current Limits

- This is a Compose kit, not a polished Windows Server installer.
- Images are built from the local source tree.
- The S3-compatible storage service is present, but current document payload storage uses the local file-storage adapter.
- Domain stores use PostgreSQL-backed runtime snapshots by default in the server-kit. Full normalized PostgreSQL repositories remain a later implementation step.
- Server update is manual: backup, update files, `server:up`, `server:migrate`, `server:seed`, health check.
