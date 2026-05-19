# Этап 6. Телематика и координаты

## Цель

Начать получать и хранить фактические координаты транспорта, чтобы дальше можно было строить план-факт, ETA и события исполнения.

## Дерево изменений

- `code/apps/api/src/tracking`
  - Новый узел этапа.
  - Отвечает за трекеры, прием координат, raw telemetry, normalized telemetry, диагностику и relay stub.
  - Публичный интерфейс: `TrackingStore`, `MonitoringAdapter`, tracking HTTP routes.
- `code/apps/api/src/master-data`
  - Остается владельцем автомобилей.
  - Tracking привязывает трекер к автомобилю через публичный `updateVehicle`.
- `code/apps/api/src/tms`
  - Остается владельцем заявок и назначений.
  - Tracking использует назначения, чтобы вернуть трек по заявке.
- `code/packages/shared`
  - Добавлено право `tracking.manage`.
- `code/db/migrations`
  - Добавлена целевая схема для trackers, raw telemetry, normalized telemetry, diagnostics и EGTS relay frames.

## Реализовано

- Модель трекера:
  - `externalId`;
  - `provider`;
  - `label`;
  - `status`;
  - `vehicleId`;
  - `lastSeenAt`.
- Привязка трекера к автомобилю.
- Прием мобильных координат.
- Generic ingest координат от трекеров, EGTS/relay и адаптеров.
- Mock `MonitoringAdapter` для пилотной телематики.
- Отдельное хранение raw telemetry и normalized telemetry.
- Дедупликация координат по organization-scoped dedupe key.
- Получение трека:
  - по автомобилю и периоду;
  - по заявке и периоду.
- Диагностический журнал:
  - ошибки приема;
  - дубли;
  - отсутствие данных;
  - пустой ответ adapter;
  - relay stub events.
- Каркас EGTS relay.

## API

- `GET /api/v1/tracking/trackers`
- `POST /api/v1/tracking/trackers`
- `POST /api/v1/tracking/trackers/:trackerId/bind`
- `POST /api/v1/tracking/mobile`
- `POST /api/v1/tracking/ingest`
- `POST /api/v1/tracking/monitoring/mock-pull`
- `POST /api/v1/tracking/egts/relay`
- `GET /api/v1/tracking/vehicles/:vehicleId/track`
- `GET /api/v1/tracking/orders/:orderId/track`
- `GET /api/v1/tracking/diagnostics`

## Инварианты

- Повторная координата не создает второй normalized point.
- Источник координаты хранится явно в каждой normalized point.
- Raw telemetry сохраняется отдельно от normalized telemetry.
- При отсутствии данных по запросу создается diagnostic event.
- TMS не читает координаты напрямую и не владеет телематикой.
- Tracking не редактирует заявку, только читает назначения.

## Результат

Платформа умеет принимать фактические координаты, хранить трек, различать источники координат и отдавать трек по автомобилю или заявке.
