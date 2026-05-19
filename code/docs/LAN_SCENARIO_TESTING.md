# LAN Scenario Testing

## Purpose

Этот документ фиксирует проверку Stage 12 для LAN-контура: один локальный сервер, два desktop-клиента, один web-клиент, общий API, серверные документы, роли, audit, restart persistence и backup/restore.

## Project Tree

```text
code
├── apps/api
│   └── /api/v1 scenario surface: auth, orders, documents, files, audit, support
├── packages/shared
│   └── public API contract used by web/desktop/mobile
├── tools
│   └── lan-scenario-check.ts
└── infra/local-server
    └── real Docker Compose LAN installation kit
```

## Automated Local Check

Из корня проекта:

```bash
npm run test:lan
```

Из `code/`:

```bash
npm run test:lan
```

Команда `tools/lan-scenario-check.ts` поднимает API на loopback-порту, но конфигурирует его как `local-lan` runtime:

- `CARGORUN_RUNTIME_PROFILE=local-lan`;
- явный `CARGORUN_PUBLIC_BASE_URL`, по умолчанию `http://192.168.1.10:4100`;
- строгие `CARGORUN_ALLOWED_ORIGINS` для web/mobile/desktop origins;
- file-backed core, master-data, TMS и runtime snapshot;
- local document storage;
- internal token для `/ready`.

Сценарий имитирует три клиента:

- desktop A: `logistician@demo.local`, `clientType=desktop`, `deviceId=lan-desktop-a`;
- desktop B: `admin@demo.local`, `clientType=desktop`, `deviceId=lan-desktop-b`;
- web: `admin@demo.local`, `clientType=web`, `deviceId=lan-web-browser`.

Проверяются:

- `/health`, `/ready`, `/api/v1/client/contract` в `local-lan`;
- CORS allowlist для разрешенного и запрещенного origin;
- login/device audit для desktop и web;
- создание заявки desktop A;
- видимость заявки desktop B и web-клиентом;
- запрет `POST /api/v1/users` для logistician;
- прикрепление документа через documents API;
- чтение document metadata, order files и file content другим клиентом;
- tenant isolation: пользователь другой организации получает `404` на файл;
- audit и support audit по `order.created`;
- отсутствие raw document body в audit output;
- рестарт сервера через отдельный probe-процесс с тем же `CARGORUN_DATA_DIR`;
- restore baseline backup: post-backup заявка исчезает, baseline заявка и документ остаются.

Это не заменяет настоящий прогон на двух физических рабочих станциях, но закрывает регрессионный слой API/runtime без Docker и без ручной настройки LAN.

## Real LAN Acceptance

Для демонстрации на реальной локальной сети используется server-kit:

```bash
cp infra/local-server/.env.example infra/local-server/.env
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
```

Дальше:

- desktop A подключается к `http://<server>:4200`;
- desktop B подключается к тому же адресу;
- browser client открывает тот же web shell;
- один пользователь создает заявку;
- другой пользователь видит заявку;
- документ прикрепляется через API;
- документ открывается другим пользователем;
- роль без нужного permission получает server-side отказ;
- audit показывает login/order/file events;
- после `server:down` и `server:up` данные не исчезают;
- после `server:backup` и `server:restore` baseline состояние восстанавливается.

Полный ручной чеклист хранится в [Stage 38 / LAN-12](../../assignment/stages/stage_38_lan_scenario_testing/ACCEPTANCE_CHECKLIST.md).

## Invariants

- Один LAN-сервер остается source of truth.
- Desktop не читает PostgreSQL, Redis, MinIO, `app_data` или document folders напрямую.
- Web, desktop и mobile используют один `/api/v1` контракт.
- Роли проверяются API, а не клиентским UI.
- Документы открываются через server-side file permissions.
- Пока часть domain stores file-backed, backup обязан включать `app_data`.
