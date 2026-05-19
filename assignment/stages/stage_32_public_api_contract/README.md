# Этап 6 / LAN-06. Stable Public API Contract

## Цель

Сделать API стабильным контрактом для web, mobile и desktop. Desktop-клиент не должен обращаться к базе данных, Redis, MinIO/S3 или локальным папкам документов напрямую.

## Project Tree

```text
code
├── packages/shared
│   ├── api-contract.ts       # route map, client rules, invariants
│   └── runtime-profile.ts    # shared client API base resolution
├── apps/api
│   └── routes.ts             # /api/v1/client/contract and version metadata
├── apps/desktop
│   ├── src/config.ts         # API-only config guard
│   └── src/api-client.ts     # desktop API client adapter
├── apps/web
│   └── server.ts             # shared API base resolution
└── apps/mobile
    └── server.ts             # shared API base resolution
```

## Что Сделано

- Добавлен shared contract `packages/shared/src/api-contract.ts`.
- Добавлен публичный endpoint `GET /api/v1/client/contract`.
- `GET /api/v1/version` теперь возвращает `publicApiContractVersion`.
- Web/mobile больше не используют скрытый dev fallback в LAN/cloud: `local-lan` и `production-cloud` требуют явный `CARGORUN_API_BASE` или `CARGORUN_PUBLIC_BASE_URL`.
- Создан `apps/desktop` как тонкий API-only клиентский узел.
- Desktop config блокирует серверные data-source переменные: `DATABASE_URL`, `REDIS_URL`, object-storage secrets, document storage dir.
- Desktop login идет через `/api/v1/auth/login` с `clientType = desktop`, `deviceId`, `deviceLabel`.
- Обновлены docs: `API_CONTRACT.md`, `LAN_DESKTOP_ARCHITECTURE.md`, `ENVIRONMENTS.md`, `CORE_PLATFORM.md`, `WEB_PRODUCTIZATION.md`, `MOBILE_PRODUCT_LINE.md`.

## Правила Реализации

- Desktop не импортирует API stores и не знает о PostgreSQL schema.
- Роли и permissions проверяются только на API.
- Клиент может скрывать кнопки по permissions, но это только UX.
- Документы прикрепляются и читаются через API.
- Worker остается server-side runtime.

## Тесты

- `packages/shared/test/client-runtime.test.ts` проверяет client API base и shared public API contract.
- `apps/api/test/public-api-contract.test.ts` проверяет contract endpoint, desktop login, desktop session metadata и API-only guard.
- Existing route tests обновлены на stage marker `stage_32_public_api_contract`.

## Acceptance Checklist

- [x] Основные API-ручки описаны в machine-readable contract.
- [x] Public API доступен клиентам через `GET /api/v1/client/contract`.
- [x] Web, mobile и desktop используют единые правила API base.
- [x] Desktop-клиент не имеет прямого доступа к БД/Redis/object storage.
- [x] Desktop scenario покрыт тестом login -> me -> sessions -> logout.
- [x] Документация и навигация обновлены.
