# Code Index

`code/` - единый исполняемый узел проекта. Здесь лежит весь runtime-код без деления по этапам: API, worker, web cabinet, mobile shell, shared-контракты, SQL-схема, инфраструктура и локальные команды.

## Runtime Tree

```text
code
├── apps
│   ├── api       # доменная API-платформа
│   ├── worker    # фоновые задачи серверного runtime
│   ├── web       # операторский web-кабинет
│   ├── mobile    # mobile driver shell
│   └── desktop   # Electron installed client shell over web/API contracts
├── db            # migrations и seeds
├── docs          # архитектурные документы runtime-модулей
├── infra         # local-server kit, k8s и будущие infra-артефакты
├── packages      # shared contracts
└── tools         # локальные проверки
```

## Навигация

- [Apps](apps/index.md)
- [API App](apps/api/index.md)
- [Web App](apps/web/index.md)
- [Desktop App](apps/desktop/index.md)
- [LAN/Desktop Architecture](docs/LAN_DESKTOP_ARCHITECTURE.md)
- [Local Server Installation](docs/LOCAL_SERVER_INSTALLATION.md)
- [LAN Scenario Testing](docs/LAN_SCENARIO_TESTING.md)
- [Document Storage](docs/DOCUMENT_STORAGE.md)
- [Public API Contract](docs/API_CONTRACT.md)
- [API Source Tree](apps/api/src/index.md)
- [Database](db/index.md)
- [Docs](docs/index.md)
- [Packages](packages/index.md)
- [Tools](tools/index.md)
- [Infra](infra/index.md)
- [Runtime README](README.md)

## Команды

Запускать из `code/`:

```bash
npm run lint
npm test
npm run migrate:list
npm run health:local
npm run test:lan
```

## Узлы Владения

- `apps/api` владеет бизнес-API и domain stores.
- `apps/worker` владеет server-side фоновыми задачами и не входит в desktop-клиенты.
- `apps/web` владеет operator workflows, navigation и client-side orchestration поверх публичного API.
- `apps/mobile` владеет водительским mobile shell.
- `apps/desktop` владеет Electron shell, выбором LAN-сервера, безопасной client boundary, read-only офлайн-кэшем, installer/update/log/diagnostic слоем, но не бизнес-правилами.
- `packages/shared` содержит общие контракты, которые нужны нескольким приложениям.
- `db/migrations` отражает целевую PostgreSQL-схему.
- `infra/local-server` владеет Docker Compose комплектом установки локального сервера.
- `tools` владеет локальными проверками, dev-командами и тонкими admin wrappers для server-kit.
  `lan-scenario-check.ts` принадлежит этому узлу и проверяет LAN acceptance без переноса бизнес-логики в tools.

## Инварианты

- UI не читает приватные коллекции API-store напрямую.
- Модули API не пробивают границы соседних модулей: связь только через публичный интерфейс узла.
- Документация runtime-модуля обновляется рядом с изменением публичного API.
- Этапные папки из `assignment/stages/` являются историей реализации, а не местом для нового кода.
- LAN/Desktop изменения не должны превращать desktop в source of truth: сервер остается владельцем данных и документов.
- Офлайн-режим desktop начинается как read-only snapshot; офлайн-редактирование требует отдельной модели конфликтов.
