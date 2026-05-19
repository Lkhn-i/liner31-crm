# Этап 13. Промышленные интеграции мониторинга

## Цель

Перевести узел `tracking` от pilot/mock-адаптера к промышленным интеграциям мониторинга: provider connections для Wialon, industrial pull координат и датчиков, operational logs, статус подключения транспорта, EGTS parsing и fallback на мобильные координаты при отказе провайдера.

## Формат этапа

Этап выполнен как runtime-расширение узла `tracking`: добавлены store/types/adapters/routes, HTTP UI в web shell, SQL-миграция и проверки.

## Дерево изменений

- `code/apps/api/src/tracking`
  - Остается владельцем trackers, provider connections, provider pulls, sensor mirror, tracker logs, vehicle connection status, EGTS parsing и fallback orchestration.
  - Публичный интерфейс этапа: `TrackingStore`, `routeTracking`, `IndustrialMonitoringAdapter`, tracking provider contracts.
- `code/apps/api/src/master-data`
  - Остается владельцем автомобилей.
  - Tracking использует только существующий vehicle ownership и связывает автомобиль с уже созданным tracker/provider connection.
- `code/apps/api/src/mobile-driver`
  - Остается владельцем mobile auth и передачи мобильной геопозиции.
  - Tracking использует уже сохраненные mobile points только как fallback source.
- `code/db`
  - Фиксирует persistent-модель `0015_tracking_industrial_integrations.sql` для provider connections, sensor mirror и tracker logs.
- `code/docs`
  - Хранит детальное описание Stage 13 industrial monitoring contracts.

## Runtime Interfaces

### Provider Connections

- Первый промышленный провайдер: `wialon`.
- Тип аутентификации первого этапа: `login_password`.
- Публичная модель: `MonitoringProviderConnection`.
- API:
  - `GET /api/v1/tracking/provider-connections`
  - `POST /api/v1/tracking/provider-connections`
  - `POST /api/v1/tracking/provider-connections/:connectionId/test`

### Vehicle Connect-Provider

- API:
  - `POST /api/v1/tracking/vehicles/:vehicleId/connect-provider`
- Body:
  - `providerConnectionId`
  - `externalTrackerId`
  - `label` optional
- Инвариант:
  - provider connection tenant-scoped и совместим по `provider`.
  - tracker создается автоматически, если для `externalTrackerId` его еще нет.

### Provider Test / Sensors / Pull

- API:
  - `POST /api/v1/tracking/provider-connections/:connectionId/test`
  - `POST /api/v1/tracking/provider-connections/:connectionId/sensors`
  - `POST /api/v1/tracking/provider-connections/:connectionId/pull`
- Контракты:
  - `ProviderConnectionTestResult`
  - `TrackerSensor`
  - `ProviderPullResult`

### Tracker Sensors / Logs

- API:
  - `GET /api/v1/tracking/trackers/:trackerId/sensors`
  - `GET /api/v1/tracking/trackers/:trackerId/logs`
- Operational log types:
  - `connection`
  - `pull`
  - `sensor_sync`
  - `egts_relay`
  - `fallback`
  - `ingest`

### Vehicle Connection-Status

- API:
  - `GET /api/v1/tracking/vehicles/:vehicleId/connection-status`
- Контракт:
  - `VehicleConnectionStatus`
- Целевые статусы:
  - `connected`
  - `degraded`
  - `offline`
  - `mobile_fallback`
  - `not_configured`

### EGTS Relay Parsing

- Сохраняется ingress route:
  - `POST /api/v1/tracking/egts/relay`
- Stage 13 добавляет:
  - разбор поддержанных EGTS position frames;
  - создание normalized telemetry points;
  - связь `EgtsRelayFrame -> telemetryPointId`;
  - tracker log `egts_relay`;
  - диагностику неподдержанных/ошибочных payload.

### Mobile Fallback При Provider Failure

- Новый mobile API не вводится.
- Tracking использует существующие mobile telemetry points как резервный источник.
- При ошибке или пустом provider pull:
  - пишет `provider_failure` или `mobile_fallback_used`;
  - возвращает `fallbackUsed` и `fallbackPoint`, если доступна свежая mobile point;
  - не скрывает исходную provider failure.

## Инварианты

- Provider connection не хранит пароль в read API, только `credentialsRef`.
- Provider pull не создает скрытых cross-branch зависимостей на `mobile-driver`; fallback работает через tracking-owned telemetry storage.
- Mobile fallback дополняет provider layer, а не подменяет его факт.
- Sensors и logs принадлежат `tracking`, а не `master-data` или `execution-control`.
- Vehicle connection status является derived read model, а не отдельным owner-модулем.

## Результат этапа

Реализован bounded subtree Stage 13: industrial-tracking doc, обновленные project indexes, контракт узла `tracking`, web-панель подключения мониторинга и acceptance checklist.
