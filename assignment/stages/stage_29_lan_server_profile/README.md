# Этап 29 / LAN-02. Режим локального сервера

Статус: реализовано как runtime-профиль и environment-контракт.

## Цель

Ввести отдельный режим локального сервера для установки в сети компании, не открывая API наружу случайно в обычном dev-режиме.

## Что Реализовано

- Добавлен runtime profile: `local-dev`, `local-lan`, `production-cloud`.
- `local-dev` остается default и слушает только loopback.
- `local-lan` слушает LAN через `0.0.0.0`, но только при явном `CARGORUN_RUNTIME_PROFILE=local-lan`.
- Добавлен `CARGORUN_PUBLIC_BASE_URL`, например `http://192.168.1.10:4100`.
- Добавлен строгий `CARGORUN_ALLOWED_ORIGINS`.
- Добавлен `CARGORUN_ALLOWED_HOSTS`.
- Web/mobile shell могут использовать LAN API через `CARGORUN_API_BASE` или `CARGORUN_PUBLIC_BASE_URL`.
- `.env.example` содержит понятный local-dev default и local-lan пример.

## Затронутые Узлы

- `../../../code/packages/shared/src/runtime-profile.ts`
- `../../../code/apps/api/src/config.ts`
- `../../../code/apps/api/src/routes.ts`
- `../../../code/apps/web/server.ts`
- `../../../code/apps/mobile/server.ts`
- `../../../code/.env.example`
- `../../../code/docs/ENVIRONMENTS.md`
- `../../../code/docs/LAN_DESKTOP_ARCHITECTURE.md`

## Инварианты

- Без env-переменных сервер не открывается в LAN.
- Desktop/web/mobile не получают прямого доступа к store/database.
- CORS не использует wildcard и не подставляет fallback trusted origin для неизвестного Origin.
- Production-cloud требует HTTPS.

## Проверка

```bash
npm run lint
npm test
npm run migrate:list
```

## Следующий Этап

Этап 30 / LAN-03: durable server runtime для локального сервера:

- PostgreSQL как основной state;
- Redis для очередей/сессий/кэша;
- object/file storage для документов;
- backup/restore сценарий;
- health/readiness для LAN-администратора.
