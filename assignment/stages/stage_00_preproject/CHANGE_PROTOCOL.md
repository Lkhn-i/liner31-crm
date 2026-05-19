# Change Protocol

## Request

- Change: выполнить первый этап из ТЗ, то есть предпроектную детализацию.
- Why: подготовить входные материалы для архитектуры, проектирования и старта разработки.
- Affected subtree: documentation / stage_00_preproject.
- Lowest safe edit node: `assignment/stages/stage_00_preproject`.

## Contract Impact

- Interfaces added / changed / removed:
  - Добавлены черновые API-контракты в `07_api_contract_draft.md`.
  - Добавлены доменные границы и публичные интерфейсы в `PROJECT_TREE.md`.
- Invariants added / changed / removed:
  - Зафиксированы tenant isolation, audit log, идемпотентность интеграций, разделение raw/normalized telemetry.
- Compatibility or migration notes:
  - Кодовой базы пока нет, миграций нет.
  - Эти документы являются входом для этапа 1, а не финальной спецификацией API.
- Nodes that must stay untouched:
  - Существующие исследовательские файлы `research/CARGORUN_FULL_FUNCTIONS.md` и `research/CARGORUN_INTEGRATIONS.md`.

## Execution Plan

1. Создать папку этапа 0.
2. Зафиксировать дерево проекта.
3. Зафиксировать MVP scope.
4. Описать бизнес-процессы.
5. Описать роли и права.
6. Описать статусы и state machines.
7. Описать интеграции первого релиза.
8. Подготовить ERD и API draft.
9. Подготовить UX-карту.
10. Подготовить открытые вопросы и чек-лист приемки.

## Verification Plan

- Leaf checks:
  - Каждый файл этапа 0 создан.
  - В каждом файле есть практический результат, а не пустая заготовка.
- Branch checks:
  - MVP scope согласован с деревом модулей.
  - API draft соответствует ERD.
  - UX map покрывает бизнес-процессы.
- Trunk checks:
  - Интеграции не нарушают границы TMS/Core/Tracking.
  - Документы не смешиваются с ЭДО.
  - Телематика не смешивает raw и normalized data.
- Root/system checks:
  - Комплект позволяет начать этап 1.
  - Все критичные открытые вопросы явно перечислены.

## Stop Conditions

- Остановиться и пересогласовать, если заказчик требует включить ЭТРН, топливо, FMS и аукционы в MVP одновременно.
- Остановиться и расширить scope, если первый клиент требует конкретную конфигурацию 1С с нестандартными полями.
- Остановиться и пересмотреть архитектуру, если нужен on-premise deployment с жесткими требованиями к изоляции.
- Остановиться и подключить юриста/оператора ЭДО, если ЭТрН становится обязательной для первого релиза.
