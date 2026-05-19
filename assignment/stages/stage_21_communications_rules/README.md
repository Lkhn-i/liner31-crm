# Этап 21. Коммуникации, уведомления и Rule Engine

## Цель

Добавить отдельный communication layer поверх существующего API и web-кабинета: inbox, channel matrix, chats, assistant digests и rule-driven задачи.

## Дерево изменений

- `assignment/stages/stage_21_communications_rules`
  - Stage-артефакты текущего прохода.
- `code/apps/api/src/communications`
  - Новый API-узел: `types.ts`, `store.ts`, `routes.ts`.
- `code/apps/api/src/execution-control/store.ts`
  - Добавлен automation sink для публикации incidents, ETA и overdue-point evaluation в rule engine без размывания ownership.
- `code/apps/api/src/mobile-driver/store.ts`
  - Driver trip chat переводится на communication thread backend, attachments проходят через тот же слой.
- `code/apps/api/src/runtime/local-state.ts`
  - Runtime snapshot теперь хранит communication state.
- `code/apps/web/public/index.html`
  - Добавлен раздел `communications`.
- `code/apps/web/public/styles.css`
  - Добавлены layout/state стили для channel settings, rules, digest schedules и chat workspace.
- `code/apps/web/public/app.js`
  - Реализованы inbox, rules/tasks, settings matrix, assistant schedules и order/driver/vehicle chat workspace.
- `code/apps/api/src/routes.ts`
  - API version обновлена до `stage_21_communications_rules`.
- `code/docs/COMMUNICATIONS_RULES.md`
  - Документ ownership и публичных контрактов communication layer.

## Границы узла

- `communications`
  - Владеет communication-specific state: deliveries, user settings, quiet-hours, chats, digest schedules/runs, rule configs и generated tasks.
  - Не владеет domain state для orders, routes, incidents, reports или users.
- `execution-control`
  - По-прежнему владеет incidents/ETA/events и только публикует их в sink.
- `mobile-driver`
  - По-прежнему владеет mobile trip/status/document surface и использует communication layer как chat backend.
- `apps/web`
  - Владеет operator UX поверх новых endpoints.

## Закрытые контуры

- `notification center`
  - unified inbox по каналам `browser/mobile/email/push`;
  - read/unread;
  - quiet-hours и per-topic matrix.
- `chat model`
  - `order chat`;
  - `driver chat`;
  - `vehicle chat`;
  - attachments.
- `assistant/report delivery`
  - `weekly_summary`;
  - `kpi_digest`;
  - configurable weekly schedule;
  - manual run из web-кабинета.
- `task rules engine`
  - `route_deviation`;
  - `missing_coordinates`;
  - `long_stop`;
  - `forecast_delay`;
  - `overdue_point`;
  - assignment to users/groups by rule config.

## Инварианты

- Communication layer не получает прямого доступа к sibling internals и работает только через published store methods и execution sink.
- Rule task создается в дополнение к incident, а не вместо него.
- Quiet-hours suppress only channel delivery, но не отменяют создание task или запись события.
- Legacy `/api/v1/notifications` сохраняется как обратносуместимый browser projection, но Stage 21 UX строится на `/api/v1/communications/*`.

## Критерий завершения

- route deviation создает не только incident, но и rule task с доставкой в inbox;
- текущий пользователь управляет topic channels и quiet-hours;
- order/driver/vehicle chats живут как отдельная рабочая поверхность, а не как demo-only поле комментария;
- assistant schedules генерируют digest и доставляют его в inbox.
