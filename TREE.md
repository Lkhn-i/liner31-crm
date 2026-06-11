# Tree-Oriented Project Map

## Root Goal

Собрать учебную платформу Liner31 CRM с четким разделением runtime-кода, задания, исследований и артефактов. Целевая продуктовая модель: полноценная CRM/TMS для транспортной компании, где локальный сервер в сети компании хранит данные и документы, а сотрудники работают через web/mobile/desktop-клиенты поверх единого API.

## Current Project Tree

```text
liner31-crm
├── code
│   ├── apps
│   │   ├── api
│   │   ├── worker
│   │   ├── web
│   │   ├── mobile
│   │   └── desktop
│   ├── packages
│   ├── db
│   ├── infra
│   ├── tools
│   └── docs
├── assignment
│   ├── LINER31_PRODUCT_VISION.md
│   ├── CARGORUN_DEVELOPMENT_TZ.md
│   └── stages
├── research
│   ├── real_access
│   ├── sources
│   ├── raw
│   └── notes
└── artifacts
```

## Target Runtime Tree

```text
code
├── apps
│   ├── api          # LAN/cloud HTTP API and domain owner
│   ├── worker       # server-side background jobs
│   ├── web          # browser operator cabinet
│   ├── mobile       # role-based mobile shell: driver, logist, manager and future field roles
│   └── desktop      # Electron installed employee client over web/API contracts
├── packages
│   └── shared       # contracts shared by clients and server
├── db               # durable schema and seeds
├── infra            # local server install kit and deployment recipes
├── tools            # verification, diagnostics, migration helpers
└── docs             # runtime architecture and environment contracts
```

## Node Ownership

### `code`

Purpose: исполняемый runtime-монорепозиторий.  
Public interface: npm scripts, HTTP API, static web/mobile shells, future desktop client, shared contracts.  
Dependencies: может читать требования из `assignment/` и исследования из `research/`, но не импортирует их как runtime-код.  
Invariants:

- нет stage-owned runtime-кода;
- каждый API-модуль владеет своим store/routes/types/tests/docs;
- cross-module доступ только через публичные интерфейсы.

### `code/apps/api`

Purpose: единый владелец бизнес-правил, прав доступа, аудита и доменных мутаций.  
Public interface: HTTP API, health/readiness/metrics, internal worker endpoints.  
Dependencies: `packages/shared`, `db`, инфраструктурные адаптеры.  
Invariants:

- desktop/web/mobile не читают приватные store API напрямую;
- все изменения заявок, документов, финансов и справочников проходят через API;
- LAN-режим не должен менять бизнес-поведение относительно web-режима.

### `code/apps/worker`

Purpose: серверные фоновые задачи рядом с API: отчеты, тяжелые операции, интеграционные jobs.  
Public interface: internal API token, worker env contract, logs and health diagnostics.  
Invariants:

- worker запускается на сервере, а не на компьютерах сотрудников;
- worker не является пользовательским клиентом и не владеет UI.

### `code/apps/web`

Purpose: браузерный операторский кабинет поверх публичного API.  
Public interface: static web shell, same-origin API proxy, browser session handling.  
Invariants:

- web остается first-class клиентом даже после появления desktop;
- web не дублирует доменные правила API.

### `code/apps/mobile`

Purpose: role-based mobile shell для водителя, логиста, руководителя и будущих полевых ролей.
Public interface: mobile UI, mobile API proxy, offline queue where documented.  
Invariants:

- mobile использует те же server-side права и lifecycle rules;
- LAN/desktop изменения не ломают mobile-сценарии;
- mobile не становится source of truth для orders, documents, telemetry или FMS state.

### `code/apps/desktop`

Purpose: Electron installed-client node for employee desktops connected to the company server.  
Public interface: server URL setup, connection diagnostics, isolated web shell window, read-only offline snapshot, Windows installer/update/log/support export actions, `DesktopApiClient` over public `/api/v1`.  
Invariants:

- desktop не хранит главную базу и документы как source of truth;
- desktop может иметь локальный read-only кэш, но синхронизация идет через API;
- desktop не выполняет офлайн-мутации без отдельного server-owned conflict-resolution контракта;
- installer/update слой обновляет только desktop client runtime, а не серверные данные;
- support export не отправляет данные автоматически и не включает secrets/raw document payloads;
- desktop открывает web shell и не переносит бизнес-логику из API/web в рабочую станцию;
- desktop shell IPC доступен только локальному экрану подключения, не удаленному web UI;
- desktop является sibling-клиентом к web/mobile, а не заменой API.

### `code/infra/local-server`

Purpose: отдельный Docker Compose комплект установки локального сервера компании.  
Public interface: `infra/local-server/docker-compose.yml`, `.env.example`, admin README, npm-команды `server:*`.  
Dependencies: `apps/api`, `apps/worker`, `apps/web`, `apps/mobile`, `db`, `tools`.  
Invariants:

- комплект устанавливает общий сервер, а не desktop-клиенты сотрудников;
- PostgreSQL, Redis, MinIO и Mailpit не открываются в LAN по умолчанию;
- API/web/mobile являются единственными пользовательскими LAN-портами;
- миграции и seeds принадлежат `code/db`, а kit только применяет их;
- backup для server-kit должен покрывать `app_data`, PostgreSQL, Redis и MinIO.

### `code/tools`

Purpose: локальные проверки, dev-команды, сценарные acceptance checks и тонкие admin wrappers.  
Public interface: npm scripts, включая `test:lan`, `lan:scenario`, `server:*`, `office:*`, `db:*`.  
Dependencies: может вызывать публичный HTTP API и инфраструктурные команды, но не становится владельцем доменной логики.  
Invariants:

- tools не импортируют приватные store API как клиентский контракт;
- LAN scenario checks проверяют поведение через `/api/v1`;
- backup/restore wrappers требуют явного подтверждения для разрушительных операций.

### `assignment`

Purpose: постановка, ТЗ, этапы и acceptance-история.  
Public interface: `LINER31_PRODUCT_VISION.md`, `CARGORUN_DEVELOPMENT_TZ.md`, stage README, acceptance чеклисты.
Dependencies: ссылается на `code/` и `research/`.  
Invariants:

- не содержит исполняемый runtime-код;
- product vision фиксируется здесь как канонический источник продуктового направления;
- этапы являются историей, а не архитектурными boundaries кода.

### `research`

Purpose: изучение исходного шаблона CargoRun, источники, raw-материалы, real-access отчеты.  
Public interface: `CARGORUN_FULL_FUNCTIONS.md`, `CARGORUN_INTEGRATIONS.md`, `real_access/index.md`.  
Dependencies: может питать `assignment/`, но не владеет требованиями после их утверждения.  
Invariants:

- не хранит секреты и персональные данные;
- не содержит runtime-код.

### `artifacts`

Purpose: временные выводы инструментов и проверочные скриншоты.  
Public interface: файловые артефакты, на которые можно ссылаться из отчетов.  
Invariants:

- не является источником истины;
- не содержит секреты.

## Change Rules

- Runtime-фичи меняются в `code/`.
- Новое требование сначала фиксируется в `assignment/`, затем реализуется в `code/`.
- Новое исследование фиксируется в `research/` и только после отбора переносится в `assignment/`.
- Перед крупным переносом обновляется эта карта дерева.
- LAN/Desktop изменения начинаются с `code/docs/LAN_DESKTOP_ARCHITECTURE.md` и `code/docs/ENVIRONMENTS.md`, затем переходят в `apps/api`, `apps/worker`, `apps/web` и будущий `apps/desktop`.
- Shared-код поднимается в `packages/shared` только когда один контракт реально нужен минимум двум runtime siblings.
