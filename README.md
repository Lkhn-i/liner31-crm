# Liner31 CRM

Учебный проект по созданию логистической CRM/TMS-платформы Liner31 CRM. Исследовательские материалы по CargoRun сохранены как шаблон предметной области, но исполняемый продукт и сборки называются Liner31 CRM.

## Структура

- `code/` - весь исполняемый код проекта.
- `assignment/` - product vision, ТЗ, постановка и история этапов.
- `research/` - анализ исходного шаблона CargoRun, источники и отчеты изучения.
- `artifacts/` - проверочные скриншоты и выводы инструментов.

Подробная навигация: [index.md](index.md).  
Tree-Oriented карта: [TREE.md](TREE.md).

## Целевая Модель

Каноническое продуктовое видение: [Liner31 Product Vision](assignment/LINER31_PRODUCT_VISION.md).

Следующий архитектурный контур: локальный сервер компании в LAN хранит базу, документы и фоновые задачи, а сотрудники работают через web/mobile и устанавливаемые macOS/Windows desktop-клиенты поверх единого API.

Подробнее: [LAN Server and Desktop Clients](code/docs/LAN_DESKTOP_ARCHITECTURE.md).
Офисный runtime: [Office Server Runtime](code/docs/OFFICE_SERVER_RUNTIME.md).
Public API contract: [Public API Contract](code/docs/API_CONTRACT.md).

## Запуск

Из корня:

```bash
npm run lint
npm test
npm run db:verify
npm run migrate:list
npm run office:up
npm run dev:api
```

Локальный LAN-сервер включается только явно:

```bash
CARGORUN_RUNTIME_PROFILE=local-lan \
CARGORUN_BIND_HOST=0.0.0.0 \
CARGORUN_PUBLIC_BASE_URL=http://192.168.1.10:4100 \
CARGORUN_ALLOWED_ORIGINS=http://192.168.1.10:4200,http://192.168.1.10:4300 \
CARGORUN_ALLOWED_HOSTS=192.168.1.10 \
npm run dev
```

Или напрямую из runtime-узла:

```bash
cd code
npm run lint
npm test
npm run db:verify
npm run dev:api
```

Backup офисного сервера:

```bash
npm run office:backup
CARGORUN_RESTORE_CONFIRM=restore npm run office:restore -- /absolute/path/to/backup
```

## Правило

Новый код пишется в `code/`. Исследования и ТЗ не смешиваются с runtime.
Desktop-клиент является отдельным API-only runtime-узлом, а не заменой API или web.
