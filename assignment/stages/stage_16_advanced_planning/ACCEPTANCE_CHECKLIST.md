# Acceptance Checklist

- [x] Добавлен новый stage-узел `stage_16_advanced_planning`.
- [x] Добавлена migration `code/db/migrations/0018_planning_advanced.sql`.
- [x] В SQL описаны planning boards по городам и машинам, board revisions, board rows и realtime board events.
- [x] В SQL описаны availability blocks, service windows и shift handovers.
- [x] В SQL описаны vehicle comments и next-trip recommendations.
- [x] Для tenant-scoped planning tables везде добавлен `organization_id`.
- [x] Добавлены FK к `vehicles`, `orders`, `users` и смежным planning/tms сущностям там, где это требуется моделью.
- [x] Добавлены уникальные и idempotency индексы для boards, revisions, events, availability blocks, service windows, handovers, recommendations и recommendation decisions.
- [x] Добавлен модульный документ `code/docs/PLANNING_ADVANCED.md`.
- [x] Обновлены `code/db/index.md`, `code/docs/index.md`, `code/README.md` и корневой `index.md`.
- [x] Добавлен runtime node `code/apps/api/src/planning` с `types.ts`, `store.ts`, `routes.ts`.
- [x] Добавлены shared permissions `planning.read`, `planning.manage`, `planning.recommend`.
- [x] `routePlanning` подключен в root router, версия API переведена на `stage_16_advanced_planning`.
- [x] Web shell содержит ручной сценарий доски, service window, vehicle comment, recommendation generate/accept/reject/events.
- [x] Добавлены focused-тесты `code/apps/api/test/planning.test.ts`.
- [x] Автомобиль со статусом `maintenance` не считается свободным.
- [x] Service window блокирует доступность автомобиля.
- [x] Board events отдаются по revision для нескольких клиентов через polling endpoint.
- [x] Recommendation содержит человекочитаемые причины.
- [x] Recommendation можно вручную принять или отклонить.

## Ограничения текущего прохода

- [ ] Runtime пока in-memory, PostgreSQL migration фиксирует target persistence для будущего DB-backed слоя.
- [ ] Realtime реализован polling-событиями по revision; websocket/SSE можно добавить отдельным этапом.
