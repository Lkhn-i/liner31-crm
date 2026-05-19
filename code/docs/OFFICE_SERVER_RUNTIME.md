# Office Server Runtime

## Purpose

Этот документ фиксирует Stage 3: локальный офисный сервер становится владельцем постоянных хранилищ. Клиенты в LAN подключаются к API/web/mobile, а не к PostgreSQL, Redis или MinIO напрямую.

## Runtime Tree

```text
office server
├── apps/api
├── apps/worker
├── postgres       # business data target
├── redis          # queues, sessions, cache target
├── minio          # S3-compatible document storage target
├── mailpit        # local email test sink
└── backups
```

## Quick Start

Из корня проекта:

```bash
npm run office:up
npm run db:verify
npm run migrate:list
```

Из папки `code/`:

```bash
npm run office:up
npm run db:verify
npm run migrate:list
```

`docker-compose.yml` поднимает PostgreSQL, Redis, MinIO, MinIO bucket init и Mailpit. Все инфраструктурные порты по умолчанию привязаны к `127.0.0.1`, чтобы база, кэш и объектное хранилище случайно не открылись в LAN.

Для установки общего сервера как отдельного комплекта используйте [Local Server Installation](LOCAL_SERVER_INSTALLATION.md). Этот комплект находится в `infra/local-server` и поднимает не только инфраструктуру, но и API, worker, web и mobile.

## LAN Bind Rules

Открывать в локальную сеть нужно API/web/mobile:

```bash
CARGORUN_RUNTIME_PROFILE=local-lan
CARGORUN_BIND_HOST=0.0.0.0
CARGORUN_WEB_BIND_HOST=0.0.0.0
CARGORUN_MOBILE_BIND_HOST=0.0.0.0
CARGORUN_PUBLIC_BASE_URL=http://192.168.1.10:4100
CARGORUN_API_BASE=http://192.168.1.10:4100
CARGORUN_ALLOWED_ORIGINS=http://192.168.1.10:4200,http://192.168.1.10:4300
CARGORUN_ALLOWED_HOSTS=192.168.1.10,liner31.local
```

PostgreSQL, Redis и MinIO остаются loopback-сервисами локального сервера:

```bash
CARGORUN_POSTGRES_BIND_ADDR=127.0.0.1
CARGORUN_REDIS_BIND_ADDR=127.0.0.1
CARGORUN_MINIO_BIND_ADDR=127.0.0.1
```

Если нужен отдельный админский доступ к MinIO console, его надо открывать осознанно через firewall/VPN, а не через общий клиентский LAN-порт.

## Migrations and Seeds

При первом старте пустого PostgreSQL volume выполняется:

1. все SQL-файлы из `db/migrations`;
2. все SQL-файлы из `db/seeds`.

Проверка assets:

```bash
npm run db:verify
```

Команда проверяет:

- наличие миграций и seed-файлов;
- монотонные номера миграций;
- непустые SQL-файлы;
- наличие schema/object declarations в миграциях;
- idempotent seed через `ON CONFLICT`;
- обязательные базовые permissions.

## Backup

Создать backup:

```bash
npm run office:backup
```

Результат складывается в `code/var/backups/liner31-crm-<timestamp>/`:

- `postgres.dump` - PostgreSQL custom-format dump;
- `redis-dump.rdb` - Redis RDB snapshot;
- `minio-data.tar` - архив объектного хранилища;
- `manifest.json` - метаданные backup.

`code/var/` игнорируется git, потому что backup может содержать реальные документы и персональные данные.

## Restore

Restore намеренно требует явного подтверждения:

```bash
CARGORUN_RESTORE_CONFIRM=restore npm run office:restore -- /absolute/path/to/backup
```

Команда:

- восстанавливает PostgreSQL через `pg_restore --clean --if-exists`;
- останавливает Redis, заменяет `dump.rdb`, запускает Redis;
- заменяет данные MinIO из `minio-data.tar`.

Перед restore на реальном сервере нужно остановить пользовательский трафик к API, иначе часть запросов может попасть в систему во время восстановления.

## Current Boundary

Stage 3 закрепляет постоянный серверный контур: PostgreSQL, Redis, S3-compatible storage, seed/migration checks и backup/restore.

Для `local-lan` server-kit бизнес/runtime state больше не должен жить в JSON-файлах на API-контейнере. Core, master-data, TMS, cross-domain runtime state и report jobs поддерживают `postgres` mode и сохраняют snapshot rows в `cargorun.runtime_snapshots`:

```bash
CARGORUN_CORE_STORE_MODE=postgres
CARGORUN_MASTER_DATA_STORE_MODE=postgres
CARGORUN_TMS_STORE_MODE=postgres
CARGORUN_RUNTIME_SNAPSHOT_MODE=postgres
CARGORUN_REPORT_JOBS_STORE=postgres
```

Это закрывает LAN-требование “сервер, а не рабочие станции, является источником данных” без переписывания всех доменных stores за один проход. Следующий архитектурный шаг для production-класса - постепенный перевод JSONB snapshot rows в нормализованные PostgreSQL repositories по доменам.

Stage 11 добавляет отдельный Docker Compose installation kit для локального сервера. `office:*` остается developer/admin инфраструктурным контуром, а `server:*` является администраторским путем установки общего LAN-сервера.

Stage 12 добавляет сценарную проверку [LAN Scenario Testing](LAN_SCENARIO_TESTING.md). Автоматический `npm run test:lan` проверяет API/runtime boundary без Docker, а реальная приемка local-server kit все равно проходит через `server:*` команды на LAN-контуре.
