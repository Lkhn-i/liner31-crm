# Tools Index

Локальные команды проекта.

## Tools

- `codex-check.mjs` - runs root verification scripts with the current Node binary when system `npm` is unavailable.
- `lint.ts` - lightweight repository lint.
- `list-migrations.ts` - lists migration and seed files.
- `health-check.ts` - checks local API/web/mobile health endpoints.
- `dev.ts` - starts local app shells.
- `verify-db-assets.ts` - validates migration and seed assets for office server startup.
- `apply-sql-assets.ts` - applies migration or seed SQL files to the running Compose PostgreSQL service.
- `office-backup.ts` - creates PostgreSQL, Redis and MinIO backup artifacts.
- `office-restore.ts` - restores PostgreSQL, Redis and MinIO from an explicit backup directory.
- `lan-scenario-check.ts` - runs a local-lan multi-client acceptance scenario with restart and restore probes.

## Rules

- Tools should stay operational and thin.
- Tools can call runtime endpoints or read project metadata, but should not own business workflows.
- `codex-check.mjs` must stay a narrow fallback for safe root checks and must not become a general script runner.
- Restore tools must require an explicit confirmation environment variable before destructive work.
- Server-kit tools may accept a compose file and env file, but they should stay thin wrappers around Docker Compose.
- LAN scenario checks may call API routes, but must not import business rules into clients or become a domain workflow owner.
