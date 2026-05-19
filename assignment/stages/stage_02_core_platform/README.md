# Этап 2. Core Platform

Статус: выполнено как рабочий API-срез поверх in-memory store и SQL-схемы.

## Где результат

Основные изменения:

- `code/apps/api/src/core`
- `code/apps/api/src/routes.ts`
- `code/packages/shared/src/contracts.ts`
- `code/db/migrations/0004_core_platform.sql`
- `code/docs/CORE_PLATFORM.md`

## Что реализовано

- Регистрация/создание организации.
- Login.
- Refresh token.
- Logout.
- `/api/v1/me`.
- Чтение/обновление текущей организации.
- Users list/create/update/disable.
- Invitations create/list/accept.
- Roles and permissions.
- Tenant isolation.
- Audit log.
- Feature flags.
- File metadata.
- Internal notifications.

## Техническое решение

Runtime-часть сделана через `CoreStore` in-memory. Это сознательное решение для этапа 2:

- можно проверить бизнес-правила без выбора ORM;
- можно покрыть tenant isolation и permissions тестами;
- SQL-миграции уже задают будущую схему хранения;
- persistence layer можно заменить на репозитории на этапе Master Data/Core hardening.

## Демо-пользователи

- `admin@demo.local` / `demo-admin-123`
- `logistician@demo.local` / `demo-logistician-123`
- `admin@second.local` / `second-admin-123`

## Проверка

Из `../../code`:

```bash
npm run lint
npm test
npm run dev:api
```

Проверка login:

```bash
curl -s http://localhost:4100/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@demo.local","password":"demo-admin-123"}'
```

## Переход к этапу 3

Следующий этап: Master Data.

Нужно реализовать:

- автомобили;
- прицепы;
- водители;
- сцепки;
- контрагенты;
- адреса/точки;
- геозоны;
- import/export Excel draft;
- архивирование справочников;
- связь с external mappings.
