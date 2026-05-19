# Этап 1. Архитектурный каркас и инфраструктура

Статус: выполнено как стартовый монорепозиторий и инфраструктурный комплект.

## Где результат

Основной каркас создан в:

- `../../code`

## Что создано

- npm workspace монорепозиторий.
- API shell: `apps/api`.
- Web shell: `apps/web`.
- Mobile driver shell: `apps/mobile`.
- Shared contracts package: `packages/shared`.
- SQL migrations: `db/migrations`.
- Seed data: `db/seeds`.
- Docker Compose: PostgreSQL, Redis, MinIO, Mailpit.
- CI draft: `.github/workflows/ci.yml`.
- Local tools: lint, tests, migration listing, health check.
- Docs: architecture, environments, observability, secrets.

## Выбранный стек этапа 1

- Node.js 25+.
- Native TypeScript type stripping.
- npm workspaces.
- PostgreSQL.
- Redis.
- S3-compatible object storage.
- Docker Compose for local development.

## Что сознательно отложено

- NestJS/Fastify/React/Expo как обязательные фреймворки.
- ORM и полноценный migration runner.
- Kubernetes production manifests.
- Реальная авторизация.
- Реальная БД-связь API.
- Worker process.

Причина: этап 1 должен дать границы, запуск и инфраструктуру, а не преждевременно закрепить фреймворки до реализации Core Platform.

## Команды проверки

Из `../../code`:

```bash
npm run lint
npm test
npm run migrate:list
npm run dev:api
```

## Переход к этапу 2

Следующий этап должен реализовать Core Platform:

- organization context;
- users;
- roles;
- auth;
- audit log;
- files;
- notifications;
- feature flags.
