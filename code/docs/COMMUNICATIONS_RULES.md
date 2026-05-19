# Communications and Rules

Документ фиксирует ownership Stage 21 communication layer поверх существующего Liner31 CRM runtime.

## Узел

- `apps/api/src/communications`
  - Владеет inbox delivery log, channel settings matrix, quiet-hours, chats по `order/driver/vehicle`, assistant digest schedules/runs и rule-driven tasks.
- `apps/api/src/execution-control`
  - Остается владельцем incidents, ETA и execution events, но публикует их в communication sink для task-routing.
- `apps/api/src/mobile-driver`
  - Остается владельцем mobile trip/status/document flows и использует communication layer как chat backend для order thread.
- `apps/web`
  - Показывает communication center, rule tasks, rules/settings forms, assistant schedules и chat workspace.

## Инварианты

- `communications` не становится новым источником истины для orders, vehicles, drivers, incidents или reports.
- Rule engine работает только на published domain events/read models и не читает sibling store internals напрямую.
- Inbox и tasks всегда tenant-scoped.
- Browser delivery может проецироваться в legacy `/api/v1/notifications`, но source of truth для Stage 21 communication UX - `/api/v1/communications/*`.
- Quiet-hours suppress only delivery channels, не исходное событие и не создание task.

## Stage 23 Mobile Product Line

- `mobile-logist` должен использовать этот же inbox/rules/chat слой для incident feed, risky trips, driver/order chat и push delivery.
- `mobile-manager` должен использовать этот же слой для critical alerts, weekly summary и KPI digest delivery.
- Product-line mobile surfaces не должны создавать отдельные owner-таблицы для quiet-hours, channel matrix или digest schedules.
- Stage 8 driver chat/push stubs остаются переходным решением; Stage 23 hardening должен стягивать delivery semantics к общему communication layer.

## Публичные контракты

- `GET /api/v1/communications/inbox`
- `POST /api/v1/communications/inbox/:id/read`
- `GET|PATCH /api/v1/communications/settings/:topic`
- `GET|PATCH /api/v1/communications/rules/:code`
- `GET /api/v1/communications/tasks`
- `POST /api/v1/communications/tasks/:id/close`
- `GET /api/v1/communications/threads`
- `POST /api/v1/communications/threads/ensure`
- `GET|POST /api/v1/communications/threads/:id/messages`
- `GET|POST /api/v1/communications/schedules`
- `POST /api/v1/communications/schedules/:id/run`
- `GET /api/v1/communications/digest-runs`

## Supported rules

- `route_deviation`
- `missing_coordinates`
- `long_stop`
- `forecast_delay`
- `overdue_point`

## Supported chat scopes

- `order`
- `driver`
- `vehicle`

## Supported digest types

- `weekly_summary`
- `kpi_digest`
