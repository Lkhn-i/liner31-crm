# Этап 26. Productize Real Integrations

## Цель

Закрыть Stage 26 как отдельный productized runtime-контур `integrations`, который владеет не только ERP-sync, но и delivery providers, dead letters, replay, operator feed и monitoring overview.

Ключевой критерий этапа: интеграции должны жить как самостоятельная subsystem с retry/idempotency/monitoring, а не как набор demo adapters и разрозненных stub flows.

## Scope текущего прохода

Текущий проход закрывает Stage 26 end-to-end:

- runtime-реализация живет в `code/apps/api/src/integrations`;
- HTTP version зафиксирован как `stage_26_integrations_productization`;
- `integrations` агрегирует operator feed и alerts через published read models `tracking` и `documents`;
- `communications` использует `integrations` как outbound send surface для email/push;
- local runtime snapshot сохраняет productized integrations subtree;
- web получил отдельный operator workspace `#integrations` для systems, providers, attempts, DLQ и monitoring.

## Дерево этапа

- `assignment/stages/stage_26_integrations_productization`
  - Stage-артефакты текущего прохода.
- `code/docs/REAL_INTEGRATIONS_PRODUCTIZATION.md`
  - Runtime-документ по ownership, API, retry/replay и monitoring.
- `code/apps/api/src/integrations`
  - Owner runtime node: `types.ts`, `adapters.ts`, `store.ts`, `routes.ts`.
- `code/apps/api/src/communications`
  - Outbound delivery seam в сторону delivery providers.
- `code/apps/api/src/tracking`
  - Published monitoring activity read model.
- `code/apps/api/src/documents`
  - Published operator activity read model.
- `code/apps/web/public`
  - Web workspace `#integrations`.

## Ownership boundaries

- `integrations`
  - владеет systems, mappings, tasks, logs, providers, attempts, dead letters, replay и monitoring aggregation;
- `tracking`
  - владеет telemetry и provider lifecycle, отдает только monitoring activity read model;
- `documents`
  - владеет EDI/originals/ETRN, отдает только operator activity read model;
- `communications`
  - владеет inbox/rules/chats и не становится owner delivery provider runtime;
- `web`
  - thin adapter над integration API.

## Инварианты

- Нельзя возвращать delivery/send logic обратно в `communications`.
- Нельзя читать private maps `tracking` и `documents` напрямую из `integrations`.
- Retry/replay и delivery send обязаны оставаться идемпотентными по явному ключу.
- File/API transport не должны разъезжаться по разным бизнес-веткам.
- Monitoring surface должен отражать failed sync, failed delivery и open DLQ в одном owner node.

## Результат текущего прохода

- `integrations` доведен до productized runtime boundary.
- Добавлены delivery providers, attempts, dead letters и replay.
- Добавлены operator feed, alerts и monitoring overview.
- `communications` интегрирован с outbound send surface без потери tenant/user scope.
- Web и docs синхронизированы с фактическим API Stage 26.
