# Этап 7. План-факт и контроль исполнения

## Цель

Сравнивать плановый маршрут и точки заявки с фактической телематикой, чтобы логист видел проблемные рейсы и причины проблем.

## Дерево изменений

- `code/apps/api/src/execution-control`
  - Новый узел этапа.
  - Отвечает за события исполнения, инциденты, ETA, план-факт правила и закрытие инцидентов.
  - Публичный интерфейс: `ExecutionControlStore`, execution HTTP routes.
- `code/apps/api/src/routing`
  - Источник планового маршрута и геозон точек.
- `code/apps/api/src/tracking`
  - Источник фактического трека.
- `code/apps/api/src/tms`
  - Владелец заявки и точек; execution-control обновляет arrival/departure только через публичный метод.
- `code/apps/api/src/core`
  - Источник пользователей и внутренних уведомлений.
- `code/packages/shared`
  - Добавлены права `execution.read` и `execution.manage`.

## Реализовано

- Расчет попадания в геозону точки.
- Автофиксация прибытия:
  - событие `geofence_entered`;
  - статус точки `arrived_auto`;
  - `actualArrivalAt`.
- Автофиксация выезда:
  - событие `geofence_exited`;
  - `actualDepartureAt`.
- Отклонение от маршрута:
  - сравнение последней координаты с геометрией маршрута;
  - инцидент `route_deviation`.
- Длительная остановка:
  - анализ последних точек трека;
  - инцидент `long_stop`.
- Отсутствие координат:
  - нет трека в периоде;
  - устаревшая последняя координата;
  - инцидент `missing_coordinates`.
- Базовый ETA:
  - расчет до следующей непосещенной точки;
  - сохранение истории `EtaSnapshot`.
- Риск опоздания:
  - risk level `on_time`, `at_risk`, `late`, `unknown`;
  - инцидент `late_risk` при опоздании.
- Инциденты:
  - создание;
  - дедупликация открытых инцидентов по типу;
  - закрытие с причиной;
  - событие закрытия.
- Уведомления логисту:
  - при новом инциденте создаются внутренние notifications для admins/logisticians/senior logisticians.

## API

- `POST /api/v1/execution/orders/:orderId/evaluate`
- `GET /api/v1/execution/orders/:orderId/summary`
- `GET /api/v1/execution/orders/:orderId/events`
- `GET /api/v1/execution/orders/:orderId/eta-history`
- `GET /api/v1/execution/incidents`
- `POST /api/v1/execution/incidents/:incidentId/close`

## Инварианты

- ETA не перезаписывается, а добавляется в историю.
- Открытый инцидент одного типа по одной заявке не дублируется.
- Закрытие инцидента требует причину.
- Execution-control не хранит телематику и не владеет маршрутом.
- TMS не тянет координаты напрямую и изменяется только через публичный метод точки.

## Результат

Логист может увидеть события по рейсу, открытые проблемы, ETA и закрыть инцидент с причиной.
