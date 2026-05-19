# Этап 11. Базовая отчетность

## Цель

Дать руководителю, логисту и бухгалтеру первые управленческие отчеты без ручной сборки таблиц: заявки, план-факт, водители, контрагенты, логисты, дебиторка, Excel-выгрузка и статус тяжелого отчета.

## Дерево изменений

- `code/apps/api/src/reports`
  - Новый узел этапа.
  - Отвечает за контракты отчетов, агрегации, Excel-compatible export и report jobs.
  - Публичный интерфейс: `ReportsStore`, `routeReports`.
- `code/apps/api/src/routes.ts`
  - Подключает `routeReports` как отдельный route-module.
  - Корневой router остается composition-only.
- `code/apps/api/src/tms`
  - Владелец заявок, точек и назначений.
  - Reports читает заявки и назначения только через публичные методы TMS.
- `code/apps/api/src/finance`
  - Владелец счетов, платежей и дебиторки.
  - Reports использует публичные finance summaries и receivables.
- `code/apps/api/src/master-data`
  - Владелец водителей и контрагентов.
- `code/apps/api/src/execution-control`
  - Владелец инцидентов и operational signals.
- `code/db/migrations`
  - Добавлена целевая SQL-схема для report jobs и export audit rows.

## Реализовано

- Общий отчет по заявкам:
  - период по плановой дате старта или дате создания;
  - статус, плановые даты, факт завершения, клиент, логист, назначения, сумма и валюта.
- План-факт отчет:
  - фактический старт по первой фактической отметке точки;
  - фактический финиш по завершению заявки или последней отметке точки;
  - отклонения старта и финиша в минутах;
  - открытые инциденты по заявке.
- Отчет по водителям:
  - количество рейсов, завершенные, активные и сумма рейсов.
- Отчет по контрагентам:
  - количество заявок, завершенные, выручка и дебиторка.
- Отчет по логистам:
  - заявки, завершенные, отмененные, открытые инциденты и выручка.
- Отчет по дебиторке:
  - счет, заявка, сумма, оплачено, остаток, просрочка, статус и срок оплаты.
- Excel export:
  - SpreadsheetML `.xls` в base64;
  - response содержит `contentType`, `filename`, `filters`, `columns`, `rowCount`;
  - workbook содержит AutoFilter и фильтры периода в metadata.
- Тяжелые отчеты:
  - report job создается в статусе `queued`;
  - запуск переводит job через `running` в `completed` или `failed`;
  - результат хранится в job и доступен по `GET`.

## API

- `GET /api/v1/reports/orders`
- `GET /api/v1/reports/plan-fact`
- `GET /api/v1/reports/drivers`
- `GET /api/v1/reports/counterparties`
- `GET /api/v1/reports/logisticians`
- `GET /api/v1/reports/receivables`
- `GET /api/v1/reports/:type/export`
- `POST /api/v1/reports/jobs`
- `GET /api/v1/reports/jobs/:jobId`
- `POST /api/v1/reports/jobs/:jobId/run`

Период передается query-параметрами `from` и `to` в ISO-формате.

## Инварианты

- Все отчеты tenant-scoped по `Actor.organization.id`.
- Все report endpoints требуют `reports.read`.
- Report jobs нельзя прочитать из другой организации.
- Reports не читает приватные `Map` соседних модулей.
- Период валидируется до расчета.
- Колонки отчета являются частью результата и используются экспортом.
- Root router не содержит бизнес-логики отчетов.

## Результат

Пользователь с правом `reports.read` может собрать управленческие отчеты за период, выгрузить их в Excel-compatible формате и запустить тяжелый отчет со статусом выполнения. Данные ограничены текущей организацией и покрыты store/API-level тестами.
