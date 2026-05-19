# Local Server Kit Index

`infra/local-server` is the installable local server kit for a company LAN.

## Files

- [README.md](README.md) - administrator runbook.
- [.env.example](.env.example) - safe template copied to `.env` before first start.
- [docker-compose.yml](docker-compose.yml) - API, worker, web, mobile, PostgreSQL, Redis, MinIO and Mailpit.
- [Dockerfile](Dockerfile) - Node runtime image for the server apps.

## Public Interface

Run from `code/`:

```bash
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
npm run server:backup
```

## Invariants

- Employee workstations connect to API/web/mobile ports only.
- PostgreSQL, Redis, MinIO and Mailpit stay loopback-bound by default.
- Desktop installers are not built by this kit.
- Server data volumes live in Docker volumes, not on employee desktops.
