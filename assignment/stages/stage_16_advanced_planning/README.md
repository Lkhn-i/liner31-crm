# Этап 16. Продвинутое планирование

## Цель

Дать логистам отдельный domain node `planning`: доску планирования по городам и машинам, объяснимую доступность парка, сервисные окна, пересменки, комментарии по ТС, realtime-обновления доски и рекомендации следующего рейса с ручным accept/reject.

## Реализованный объем

- `code/db/migrations/0018_planning_advanced.sql`
- `code/docs/PLANNING_ADVANCED.md`
- `README.md` и `ACCEPTANCE_CHECKLIST.md` текущего stage
- обновленные `code/db/index.md`, `code/docs/index.md`, `code/README.md`, `../index.md`
- `code/apps/api/src/planning/types.ts`
- `code/apps/api/src/planning/store.ts`
- `code/apps/api/src/planning/routes.ts`
- `code/apps/api/test/planning.test.ts`
- shared permissions `planning.read`, `planning.manage`, `planning.recommend`
- web-shell сценарий планирования в `code/apps/web/public`

## Узел дерева

- `planning`
  - Владеет city/vehicle planning boards, board revisions/events, availability blocks, service windows, shift handovers, vehicle comments и next-trip recommendations.
  - Читает `orders` и `order_assignments` из `tms`.
  - Читает `vehicles`, `trailers`, `drivers` и организационный контекст из `master-data/core`.
  - Читает ETA/plan-fact сигналы из `execution-control`.
  - Не назначает рейс автоматически и не переписывает владельцев соседних доменов.

## Runtime Interfaces

Публичный контракт этапа:

- `GET /api/v1/planning/board?from&to&city`
- `GET /api/v1/planning/availability`
- `GET /api/v1/planning/events?afterRevision=N`
- `GET /api/v1/planning/board/updates?sinceRevision=N`
- `GET /api/v1/planning/service-windows`
- `POST /api/v1/planning/service-windows`
- `POST /api/v1/planning/service-windows/:id/cancel`
- `GET /api/v1/planning/shift-handovers`
- `POST /api/v1/planning/shift-handovers`
- `POST /api/v1/planning/shift-handovers/:id/complete`
- `POST /api/v1/planning/shift-handovers/:id/cancel`
- `GET /api/v1/planning/vehicles/:vehicleId/comments`
- `POST /api/v1/planning/vehicles/:vehicleId/comments`
- `GET /api/v1/planning/recommendations`
- `POST /api/v1/planning/recommendations/generate`
- `POST /api/v1/planning/recommendations/:recommendationId/accept`
- `POST /api/v1/planning/recommendations/:recommendationId/reject`

## Target SQL Model

Миграция `0018_planning_advanced.sql` добавляет отдельные planning-owned таблицы:

- `planning_boards` - board instances по scope `city` или `vehicle`.
- `planning_board_revisions` - append-only ревизии доски с idempotency key.
- `planning_board_rows` - snapshot строк по машинам внутри ревизии.
- `planning_board_events` - realtime-журнал событий доски.
- `planning_service_windows` - сервисные и ремонтные окна ТС.
- `planning_shift_handovers` - окна пересменки и передачи машины.
- `planning_availability_blocks` - итоговые интервалы доступности/недоступности ТС.
- `planning_vehicle_comments` - внутренние комментарии логиста/диспетчера/механика по машине.
- `planning_next_trip_recommendations` - объяснимые предложения следующего рейса.
- `planning_recommendation_decisions` - ручные accept/reject решения по рекомендациям.

## Инварианты

- Доступность ТС вычисляется из assignment, service window, shift handover и ручных блокировок; свободная машина не может игнорировать пересекающийся блок недоступности.
- Realtime-доска опирается на append-only revisions/events; повторная публикация не должна создавать дубль при том же idempotency key.
- Recommendation не назначает заказ автоматически; только сохраняет предложение и ручное решение пользователя.
- Комментарий к машине остается tenant-scoped и при необходимости может ссылаться на конкретный order/board.
- Причина недоступности и причина рекомендации должны быть читаемы человеком, а не только encoded в статусе.

## Результат текущего прохода

Stage 16 реализован как in-memory runtime MVP с API/store/routes, правами доступа, web-сценарием, SQL target schema и focused-тестами. Персистентная PostgreSQL-реализация остается следующим техническим усилением поверх уже зафиксированной схемы.
