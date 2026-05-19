# Local Server Installation Kit

This kit installs the Liner31 CRM local company server with Docker Compose.

## Topology

```text
local server
├── api       -> http://<server>:4100
├── web       -> http://<server>:4200
├── mobile    -> http://<server>:4300
├── worker    -> internal API jobs
├── postgres  -> loopback only
├── redis     -> loopback only
├── minio     -> loopback only
└── mailpit   -> loopback only
```

Employee desktops and browsers connect to `api`, `web` and `mobile`. They do not connect to PostgreSQL, Redis or MinIO directly.

## First Install

Run from `code/`:

```bash
cp infra/local-server/.env.example infra/local-server/.env
```

Edit `infra/local-server/.env`:

- set `CARGORUN_SERVER_HOST` to the server LAN IP or DNS name;
- update all URL variables from `192.168.1.10` to that address;
- change `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD` and `CARGORUN_INTERNAL_API_TOKEN`;
- keep database, Redis and MinIO bind addresses as `127.0.0.1` unless an administrator deliberately exposes them.

Validate Compose:

```bash
npm run server:config
npm run server:config:local
```

`server:config` validates the committed template. `server:config:local` validates your edited `.env`.

Start the server:

```bash
npm run server:up
npm run server:migrate
npm run server:seed
```

PostgreSQL also applies `db/migrations` and `db/seeds` automatically when the volume is empty. The explicit `server:migrate` and `server:seed` commands are kept as administrator-visible setup steps and for idempotent re-application after updates.

## Daily Operations

```bash
npm run server:logs
npm run server:backup
npm run server:down
```

Restore requires an explicit confirmation:

```bash
CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- /absolute/path/to/backup
```

## Health Check

From the server machine:

```bash
npm run health:local
```

From another LAN machine, open:

- `http://<server>:4200`
- `http://<server>:4300`
- desktop client -> server URL `http://<server>:4200`

## Update Path

For the study project the server is updated manually:

1. take a backup with `npm run server:backup`;
2. update the project files;
3. run `npm run server:up`;
4. run `npm run server:migrate`;
5. run `npm run server:seed`;
6. check API/web/mobile health.

A polished server installer can be added later on top of this Compose kit.

## Boundary

This kit installs the shared server. It does not install employee desktop clients and does not move data to workstations.
