# Этап 37 / LAN-11. Локальный сервер как отдельный комплект установки

## Цель

Сделать локальный сервер отдельным комплектом установки для администратора компании. Комплект должен ставиться отдельно от desktop-клиента и поднимать общий серверный контур: API, worker, web, mobile, PostgreSQL, Redis, MinIO, backup/restore и health checks.

## Дерево Владения

```text
code
├── infra/local-server
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── .env.example
│   ├── README.md
│   └── index.md
├── tools
│   ├── apply-sql-assets.ts
│   ├── office-backup.ts
│   └── office-restore.ts
└── docs
    └── LOCAL_SERVER_INSTALLATION.md
```

Граница этапа: server-kit устанавливает общий сервер. Он не устанавливает desktop-клиенты сотрудников и не переносит PostgreSQL, Redis, MinIO, документы или server secrets на рабочие станции.

## Реализовано

- создан отдельный комплект `code/infra/local-server`;
- добавлен Dockerfile для серверных Node-приложений;
- добавлен `docker-compose.yml`, который поднимает:
  - `api`;
  - `worker`;
  - `web`;
  - `mobile`;
  - `postgres`;
  - `redis`;
  - `minio`;
  - `mailpit`;
- добавлен `.env.example` для администратора локального сервера;
- LAN-facing порты API/web/mobile открываются явно;
- PostgreSQL, Redis, MinIO и Mailpit остаются loopback-only по умолчанию;
- добавлены root/code команды `server:*`;
- добавлены команды `npm run migrate` и `npm run seed`;
- добавлен `tools/apply-sql-assets.ts` для явного применения migrations/seeds в running Compose PostgreSQL;
- `office-backup.ts` и `office-restore.ts` теперь могут работать с отдельным compose/env-file;
- `server:backup` включает `app_data` вместе с PostgreSQL, Redis и MinIO;
- добавлена документация [Local Server Installation](../../../code/docs/LOCAL_SERVER_INSTALLATION.md);
- обновлена навигация `index.md`, `assignment/index.md`, `code/index.md`, `code/docs/index.md`, `code/infra/index.md`, `TREE.md`.

## Команды

Из `code/`:

```bash
cp infra/local-server/.env.example infra/local-server/.env
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
```

Операции:

```bash
npm run server:logs
npm run server:backup
CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- /absolute/path/to/backup
npm run server:down
```

Короткая учебная модель этапа сохранена:

```bash
docker compose up -d
npm run migrate
npm run seed
```

В проекте она оформлена отдельными `server:*` командами, чтобы не смешивать установочный серверный контур с dev/office infra contour.

## Инварианты

- desktop/web/mobile остаются клиентами локального сервера;
- desktop installer/update flow остается в [Этапе 36](../stage_36_desktop_installer_updates/README.md);
- server-kit не владеет бизнес-логикой API;
- migrations и seeds остаются в `code/db`;
- server-kit не публикует database/object-storage credentials клиентам;
- backup должен покрывать все данные, которые реально нужны текущему study-runtime.

## Ограничения

- это Docker Compose kit, не красивый Windows Server installer;
- серверные images собираются из локального source tree;
- S3-compatible сервис присутствует в контуре, но текущий document payload storage использует local file-storage adapter;
- часть domain runtime stores пока file-backed, поэтому `app_data` входит в backup;
- полноценные PostgreSQL repositories для всех доменов остаются отдельным будущим этапом.

## Проверки

```bash
npm run server:config
npm run server:config:local
npm run db:verify
npm run migrate:list
npm run lint
npm test
```
