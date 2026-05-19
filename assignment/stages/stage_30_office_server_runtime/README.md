# Этап 30 / LAN-03. Офисный сервер как источник данных

## Цель

Перевести локальный LAN-контур с временного dev/server состояния на постоянные серверные хранилища: PostgreSQL для данных, Redis для очередей/сессий/кэша, S3-compatible storage для документов и понятный backup/restore.

## Tree Ownership

```text
code
├── docker-compose.yml     # office server services and volumes
├── db
│   ├── init               # first-start SQL apply script
│   ├── migrations         # PostgreSQL schema
│   └── seeds              # idempotent base data
├── tools                  # db verification, backup, restore
└── docs                   # office server operating contract
```

## Что Реализовано

- `docker-compose.yml` приведен к офисному серверному режиму: PostgreSQL, Redis, MinIO, MinIO init и Mailpit.
- PostgreSQL, Redis, MinIO и Mailpit по умолчанию слушают `127.0.0.1`, чтобы не открыть инфраструктуру в LAN случайно.
- PostgreSQL получает миграции и seed-файлы при первом старте пустого volume.
- Redis получил постоянное хранилище `redis_data`, AOF и RDB snapshot.
- MinIO получил bucket initialization через `minio-init`.
- Добавлены команды:
  - `npm run office:up`;
  - `npm run office:down`;
  - `npm run db:verify`;
  - `npm run db:seed:check`;
  - `npm run office:backup`;
  - `npm run office:restore`.
- Добавлены backup/restore tools для PostgreSQL, Redis и MinIO.
- Seed permissions дополнены master-data правами.
- Обновлены `.env.example`, README, environment docs, database/tools indexes и навигация.

## Acceptance Criteria

- Офисные сервисы запускаются одной командой `npm run office:up`.
- SQL assets проходят `npm run db:verify`.
- Миграции и seeds видны через `npm run migrate:list`.
- Backup создается через `npm run office:backup`.
- Restore требует `CARGORUN_RESTORE_CONFIRM=restore`.
- Документация объясняет, какие порты можно открывать в LAN, а какие должны оставаться локальными на сервере.

## Boundaries

Этот этап делает постоянный серверный контур и операционные команды. Полный перевод текущих демо file-backed domain stores на PostgreSQL repositories остается следующим техническим этапом, потому что это затрагивает бизнес-модули API и требует отдельной миграции данных/тестов.

## Verification

Проверки этапа:

```bash
npm run db:verify
npm run migrate:list
npm run lint
npm test
docker compose config
```
